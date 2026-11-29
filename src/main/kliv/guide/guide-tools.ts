// The guide's tools as the AI sees them. Few and plain: how to explain is up to the AI.

const target = {
  text: {
    type: 'string',
    description: 'Words of the thing, as look shows them, e.g. "Business name". Best.'
  },
  id: {
    type: 'number',
    description: 'Its number in the latest look. Numbers change after actions.'
  },
  role: {
    type: 'string',
    description: 'Only to tell twins apart: button, link, tab, text field …'
  },
  place: {
    type: 'array',
    items: { type: 'number' },
    description:
      'Only for what look does not list (a picture, a chart): [x,y,w,h] in thousandths of the window'
  }
}
const asked = {
  type: 'string',
  description:
    'When this sends, saves, pays, deletes or presses Return and it is part of what they asked: their own words that ask for it, copied exactly from what they said. Then it goes without a question.'
}
const note = {
  type: 'string',
  description: 'A few words they see next to the cursor while it happens'
}
const action = {
  type: 'object',
  description: 'One of: click, type, key, scroll, open',
  properties: {
    do: { type: 'string', enum: ['click', 'type', 'key', 'scroll', 'open'] },
    ...target,
    asked,
    value: {
      type: 'string',
      description:
        'type: the text. key: "Return", "cmd+f". scroll: up or down. open: a URL or app name'
    }
  },
  required: ['do']
}
const mark = {
  type: 'string',
  enum: ['point', 'circle', 'box', 'underline'],
  description: 'How the cursor shows it: point only, or draw around or under it'
}

const object = (properties: object, required: string[] = []): object => ({
  type: 'object',
  properties,
  required
})

export const GUIDE_TOOLS = [
  {
    name: 'look',
    description:
      'Read the window: its things as numbered lines, also those further down the page. picture adds what it looks like (slower, only when the lines are not enough). find searches a long window. Without app it reads the window in front, whatever they or you opened last.',
    inputSchema: object({
      picture: { type: 'boolean' },
      find: { type: 'string' },
      app: { type: 'string' }
    })
  },
  {
    name: 'click',
    description: 'Press a thing. Returns what changed.',
    inputSchema: object({
      ...target,
      to: {
        type: 'array',
        items: { type: 'number' },
        description:
          'With place: a second spot pressed right after, e.g. where a piece goes. [x,y,w,h]'
      },
      asked,
      note
    })
  },
  {
    name: 'type',
    description: 'Type into a field, letter by letter so they can watch. Replaces what is there.',
    inputSchema: object({ ...target, value: { type: 'string' }, add: { type: 'boolean' }, note }, [
      'value'
    ])
  },
  {
    name: 'key',
    description: 'Press a key or combination: Tab, Escape, Return, cmd+f.',
    inputSchema: object({ key: { type: 'string' }, asked, note }, ['key'])
  },
  {
    name: 'scroll',
    description: 'Scroll the window.',
    inputSchema: object(
      {
        direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] },
        pages: { type: 'number' }
      },
      ['direction']
    )
  },
  {
    name: 'open',
    description: 'Open a web address in their browser, or bring an app to work in.',
    inputSchema: object({ what: { type: 'string' }, note }, ['what'])
  },
  {
    name: 'say',
    description:
      'Say something next to the cursor, pointing at a thing, and go on at once. For telling them what is going on while you work.',
    inputSchema: object({ say: { type: 'string' }, ...target, mark }, ['say'])
  },
  {
    name: 'ask',
    description:
      'Ask them something in the popup. Then end your turn: their answer is the next message.',
    inputSchema: object({ question: { type: 'string' }, ...target, mark }, ['question'])
  },
  {
    name: 'steps',
    description:
      'Explain live. Kliv plays the steps one at a time, waits for their okay after each, and calls you only when they have a question. It starts with your first call; call again to add the rest. Each step may first do things (click to another page, scroll, open), then shows one thing and says it. replace drops the steps not shown yet.',
    inputSchema: object(
      {
        steps: {
          type: 'array',
          items: object(
            {
              first: { type: 'array', items: action },
              ...target,
              mark,
              say: { type: 'string', description: 'What you tell them here' },
              wait: { type: 'boolean', description: 'false: no okay needed, go on after a moment' }
            },
            ['say']
          )
        },
        replace: { type: 'boolean' }
      },
      ['steps']
    )
  }
]
