// What Kliv needs from the Mac, one job per run, then it ends:
//   kliv-screen shot <displayId> <windowId>   the display without that window, to stdout: "<w> <h>\n" then RGBA (sRGB)
//   kliv-screen snap <windowId>               stdin: [[x,y,w,h],...] in screen points; stdout: the real button, field or
//                                            text under each, [[x,y,w,h]|null,...]. Never presses or changes anything.
//   kliv-screen scroll <windowId>             stdin lines "x y dx dy": scrolls what is under that window there, until stdin ends
//   kliv-screen activate <pid>                brings that app back in front
//   kliv-screen front <windowId> [x y w h]    the ordinary window under that one (on that display): {pid, app, windowId}
import AppKit
import ApplicationServices
import ScreenCaptureKit

func fail(_ code: Int32, _ words: String) -> Never {
  FileHandle.standardError.write(Data((words + "\n").utf8))
  exit(code)
}

// MARK: - shot

@available(macOS 14.0, *)
func shot(display: CGDirectDisplayID, without: CGWindowID) async throws -> CGImage {
  let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
  guard let screen = content.displays.first(where: { $0.displayID == display }) else {
    fail(3, "no such display")
  }
  let filter = SCContentFilter(
    display: screen, excludingWindows: content.windows.filter { $0.windowID == without })
  let settings = SCStreamConfiguration()
  let scale = CGFloat(filter.pointPixelScale)
  settings.width = Int(filter.contentRect.width * scale)
  settings.height = Int(filter.contentRect.height * scale)
  settings.showsCursor = false
  settings.colorSpaceName = CGColorSpace.sRGB
  return try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: settings)
}

func write(_ image: CGImage) {
  let (w, h) = (image.width, image.height)
  var pixels = Data(count: w * h * 4)
  let drawn = pixels.withUnsafeMutableBytes { buffer -> Bool in
    guard
      let context = CGContext(
        data: buffer.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
        space: CGColorSpace(name: CGColorSpace.sRGB)!,
        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
    else { return false }
    context.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    return true
  }
  guard drawn else { fail(4, "no picture") }
  FileHandle.standardOutput.write(Data("\(w) \(h)\n".utf8))
  FileHandle.standardOutput.write(pixels)
}

// MARK: - snap

struct Under {
  let pid: pid_t
  let layer: Int32
  let bounds: CGRect
}

func windowsBelow(_ id: CGWindowID) -> [Under] {
  let list = CGWindowListCopyWindowInfo([.optionOnScreenBelowWindow, .excludeDesktopElements], id)
  return (list as? [[String: Any]] ?? []).compactMap { info in
    guard let pid = info[kCGWindowOwnerPID as String] as? pid_t,
      (info[kCGWindowAlpha as String] as? Double ?? 1) > 0.05,
      let box = info[kCGWindowBounds as String] as? NSDictionary,
      let bounds = CGRect(dictionaryRepresentation: box), bounds.width > 20, bounds.height > 8
    else { return nil }
    let layer = Int32(info[kCGWindowLayer as String] as? Int ?? 0)
    return Under(pid: pid, layer: layer, bounds: bounds)
  }
}

func frame(_ element: AXUIElement) -> CGRect? {
  var place: CFTypeRef?
  var size: CFTypeRef?
  guard
    AXUIElementCopyAttributeValue(element, kAXPositionAttribute as CFString, &place) == .success,
    AXUIElementCopyAttributeValue(element, kAXSizeAttribute as CFString, &size) == .success,
    let place, let size, CFGetTypeID(place) == AXValueGetTypeID(),
    CFGetTypeID(size) == AXValueGetTypeID()
  else { return nil }
  var point = CGPoint.zero
  var extent = CGSize.zero
  AXValueGetValue(place as! AXValue, .cgPoint, &point)
  AXValueGetValue(size as! AXValue, .cgSize, &extent)
  return extent.width > 3 && extent.height > 3 ? CGRect(origin: point, size: extent) : nil
}

func parent(_ element: AXUIElement) -> AXUIElement? {
  var found: CFTypeRef?
  guard
    AXUIElementCopyAttributeValue(element, kAXParentAttribute as CFString, &found) == .success,
    let found, CFGetTypeID(found) == AXUIElementGetTypeID()
  else { return nil }
  return (found as! AXUIElement)
}

/// How much two boxes are the same box, 0 to 1.
func sameness(_ a: CGRect, _ b: CGRect) -> CGFloat {
  let both = a.intersection(b)
  if both.isNull { return 0 }
  let shared = both.width * both.height
  return shared / (a.width * a.height + b.width * b.height - shared)
}

func snap(_ box: CGRect, _ windows: [Under]) -> CGRect? {
  let middle = CGPoint(x: box.midX, y: box.midY)
  guard let window = windows.first(where: { $0.bounds.contains(middle) }) else { return nil }
  // The menu bar is drawn by the Mac, but its menus belong to the app in front.
  let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
  let pid = window.layer == CGWindowLevelForKey(.mainMenuWindow) ? front ?? window.pid : window.pid
  let app = AXUIElementCreateApplication(pid)
  AXUIElementSetMessagingTimeout(app, 0.3)
  var hit: AXUIElement?
  guard
    AXUIElementCopyElementAtPosition(app, Float(middle.x), Float(middle.y), &hit) == .success
  else { return nil }
  var best: (box: CGRect, same: CGFloat)?
  var element = hit
  for _ in 0..<5 {
    guard let now = element else { break }
    AXUIElementSetMessagingTimeout(now, 0.3)
    if let real = frame(now) {
      let same = sameness(real, box)
      if same > (best?.same ?? 0) { best = (real, same) }
    }
    element = parent(now)
  }
  guard let best, best.same > 0.3 else { return nil }
  return best.box
}

// MARK: - scroll

typealias SetWindowLocation = @convention(c) (CGEvent, CGPoint) -> Void

/// His own scrolling, handed to the window under the layer. Only scroll events are ever made here.
func passScrolls(under layer: CGWindowID) {
  let sky = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY)
  let symbol = dlsym(sky, "CGEventSetWindowLocation")
  let setLocation = symbol.map { unsafeBitCast($0, to: SetWindowLocation.self) }
  var found: (pid: pid_t, id: CGWindowID, bounds: CGRect)?
  var foundAt = Date.distantPast
  while let line = readLine() {
    let n = line.split(separator: " ").compactMap { Double($0) }
    guard n.count == 4 else { continue }
    let point = CGPoint(x: n[0], y: n[1])
    if found?.bounds.contains(point) != true || Date().timeIntervalSince(foundAt) > 0.4 {
      let list = CGWindowListCopyWindowInfo([.optionOnScreenBelowWindow, .excludeDesktopElements], layer)
      found = nil
      for info in list as? [[String: Any]] ?? [] {
        guard (info[kCGWindowLayer as String] as? Int ?? 0) >= 0,
          (info[kCGWindowLayer as String] as? Int ?? 0) < 20,
          (info[kCGWindowAlpha as String] as? Double ?? 1) > 0.05,
          let pid = info[kCGWindowOwnerPID as String] as? pid_t,
          let id = info[kCGWindowNumber as String] as? CGWindowID,
          let box = info[kCGWindowBounds as String] as? NSDictionary,
          let bounds = CGRect(dictionaryRepresentation: box), bounds.contains(point)
        else { continue }
        found = (pid, id, bounds)
        break
      }
    }
    foundAt = Date()
    guard let target = found,
      let event = CGEvent(
        scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: Int32(-n[3]),
        wheel2: Int32(-n[2]), wheel3: 0)
    else { continue }
    event.location = point
    event.setIntegerValueField(CGEventField(rawValue: 51)!, value: Int64(target.id))
    setLocation?(
      event, CGPoint(x: point.x - target.bounds.minX, y: point.y - target.bounds.minY))
    event.postToPid(target.pid)
  }
}

/// The ordinary window on top at this point, Kliv's own layer left out.
func topWindow(at point: CGPoint, under layer: CGWindowID) -> CGWindowID? {
  let options: CGWindowListOption =
    layer == 0 ? [.optionOnScreenOnly, .excludeDesktopElements] : [.optionOnScreenBelowWindow, .excludeDesktopElements]
  let top = (CGWindowListCopyWindowInfo(options, layer) as? [[String: Any]] ?? []).first { info in
    let box = info[kCGWindowBounds as String] as? NSDictionary
    let bounds = box.flatMap { CGRect(dictionaryRepresentation: $0) } ?? .zero
    let level = info[kCGWindowLayer as String] as? Int ?? 0
    return level >= 0 && level < 20 && (info[kCGWindowAlpha as String] as? Double ?? 1) > 0.05
      && bounds.contains(point)
  }
  return top?[kCGWindowNumber as String] as? UInt32
}

// MARK: - start

let words = CommandLine.arguments
switch words.count > 1 ? words[1] : "" {
case "shot":
  guard words.count == 4, let display = UInt32(words[2]), let window = UInt32(words[3]) else {
    fail(2, "shot <displayId> <windowId>")
  }
  guard CGPreflightScreenCaptureAccess() else {
    CGRequestScreenCaptureAccess()
    fail(5, "no permission")
  }
  guard #available(macOS 14.0, *) else { fail(6, "macOS 14 needed") }
  _ = NSApplication.shared  // ScreenCaptureKit wants a window server connection
  Task {
    do {
      write(try await shot(display: display, without: window))
      exit(0)
    } catch {
      fail(4, error.localizedDescription)
    }
  }
  DispatchQueue.main.asyncAfter(deadline: .now() + 5) { fail(7, "too slow") }
  RunLoop.main.run()
case "snap":
  guard words.count == 3, let window = UInt32(words[2]),
    let boxes = try? JSONSerialization.jsonObject(
      with: FileHandle.standardInput.readDataToEndOfFile()) as? [[Double]]
  else { fail(2, "snap <windowId>") }
  DispatchQueue.global().asyncAfter(deadline: .now() + 2.5) { fail(7, "too slow") }
  let windows = AXIsProcessTrusted() ? windowsBelow(window) : []
  let found: [Any] = boxes.map { b in
    guard b.count == 4, b[2] > 0, b[3] > 0,
      let real = snap(CGRect(x: b[0], y: b[1], width: b[2], height: b[3]), windows)
    else { return NSNull() }
    return [real.minX, real.minY, real.width, real.height].map { Double($0) }
  }
  FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: found))
case "scroll":
  guard words.count == 3, let window = UInt32(words[2]) else { fail(2, "scroll <windowId>") }
  guard AXIsProcessTrusted() else { fail(5, "no permission") }
  passScrolls(under: window)
case "click":
  // One left click at this point of the screen, as the user's own: Kliv's layer lets it through first.
  guard words.count == 4, let x = Double(words[2]), let y = Double(words[3]) else { fail(2, "click <x> <y>") }
  guard AXIsProcessTrusted() else { fail(5, "no permission") }
  let point = CGPoint(x: x, y: y)
  for type in [CGEventType.leftMouseDown, .leftMouseUp] {
    let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: point, mouseButton: .left)
    event?.setIntegerValueField(.mouseEventClickState, value: 1)
    event?.post(tap: .cghidEventTap)
    usleep(25_000)
  }
case "activate":
  guard words.count == 3, let pid = Int32(words[2]),
    let app = NSRunningApplication(processIdentifier: pid), let url = app.bundleURL
  else { fail(2, "activate <pid>") }
  let how = NSWorkspace.OpenConfiguration()
  how.activates = true
  NSWorkspace.shared.openApplication(at: url, configuration: how) { _, _ in exit(0) }
  DispatchQueue.main.asyncAfter(deadline: .now() + 3) { exit(7) }
  RunLoop.main.run()
case "front":
  // front <windowId> [x y w h]: with a display's bounds, only a window whose middle is on that display counts.
  guard words.count == 3 || words.count == 7, let window = UInt32(words[2]) else {
    fail(2, "front <windowId> [x y w h]")
  }
  let n = words.dropFirst(3).compactMap { Double($0) }
  let display = n.count == 4 ? CGRect(x: n[0], y: n[1], width: n[2], height: n[3]) : nil
  let list = CGWindowListCopyWindowInfo([.optionOnScreenBelowWindow, .excludeDesktopElements], window)
  let front = (list as? [[String: Any]] ?? []).first { info in
    let box = info[kCGWindowBounds as String] as? NSDictionary
    let bounds = box.flatMap { CGRect(dictionaryRepresentation: $0) } ?? .zero
    return info[kCGWindowLayer as String] as? Int == 0
      && (info[kCGWindowAlpha as String] as? Double ?? 1) > 0.05 && bounds.width > 160
      && bounds.height > 120
      && (display.map { $0.contains(CGPoint(x: bounds.midX, y: bounds.midY)) } ?? true)
  }
  guard let front else { fail(3, "no window") }
  let answer: [String: Any] = [
    "pid": front[kCGWindowOwnerPID as String] ?? 0,
    "app": front[kCGWindowOwnerName as String] ?? "",
    "windowId": front[kCGWindowNumber as String] ?? 0,
  ]
  FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: answer))
case "seen":
  // Is this window the one on top at this point (Kliv's own layer left out)? 1 or 0.
  guard words.count == 6, let layer = UInt32(words[2]), let window = UInt32(words[3]),
    let x = Double(words[4]), let y = Double(words[5])
  else { fail(2, "seen <layerId> <windowId> <x> <y>") }
  let top = topWindow(at: CGPoint(x: x, y: y), under: layer)
  FileHandle.standardOutput.write((top == window ? "1" : "0").data(using: .utf8)!)
case "watch":
  // The same question, asked over and over by a live guide: "<windowId> <x> <y>" in, "1" or "0" out, a line each.
  guard words.count == 3, let layer = UInt32(words[2]) else { fail(2, "watch <layerId>") }
  while let line = readLine() {
    let n = line.split(separator: " ").compactMap { Double($0) }
    guard n.count == 3 else { continue }
    let top = topWindow(at: CGPoint(x: n[1], y: n[2]), under: layer)
    print(top == UInt32(n[0]) ? "1" : "0")
    fflush(stdout)
  }
default:
  fail(2, "kliv-screen shot|snap|scroll|click|activate|front|seen|watch")
}
