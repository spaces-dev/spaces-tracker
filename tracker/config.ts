import type { TrackerConfig } from './types.ts'

export const Config: TrackerConfig = {
  Sources: [
    {
      name: 'spaces',
      url: 'http://spac.me',
      // http://spac.me/js/revisions.json
      revisions: '/js/revisions.json',
      isPrimary: true,
    },
    {
      name: 'kinotam',
      url: 'https://kinotam.pro',
      // https://kinotam.pro/js/revisions.json
      revisions: '/js/revisions.json',
    },
    {
      name: 'strip2',
      url: 'https://strip2.in',
      // https://strip2.co/js/revisions.json
      revisions: '/js/revisions.json',
      locale: 'ru',
    },
  ],
  RequestHeaders: {
    Cookie: 'sandbox=beta',
  },
  Concurrency: 10,
  GitDiffExclude: [
    '**/revisions.json',
    '**/assets.json',
    '**/icons.json',
  ],
  Models: [
    'nvidia/nemotron-3-ultra-550b-a55b:free',
    'nvidia/nemotron-3-super-120b-a12b:free',
    'nvidia/nemotron-3.5-lightning:free',
    'google/gemma-4-31b-it:free',
    'poolside/laguna-s-2.1:free',
    'cohere/north-mini-code:free',
    'nex-agi/nex-n2.5-pro:free',
    'google/gemma-4-26b-a4b-it:free',
    'poolside/laguna-xs-2.1:free',
    'openrouter/free',
  ],
  IconsPath: 'icons.json',
  AssetsPath: 'assets.json',
  RevisionsPath: 'revisions.json',
}
