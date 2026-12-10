import { storeJson } from '../fileModels/store.json'
import { i18n } from '../i18n'
import { sdk } from '../sdk'
import { searchSettingsError } from '../utils'

const { InputSpec, List, Value } = sdk

const inputSpec = InputSpec.of({
  searchDays: Value.number({
    name: i18n('Search Interval'),
    description: i18n(
      'How often cross-seed searches your indexers for every eligible torrent. Leave empty to turn scheduled searches off.',
    ),
    default: 1,
    required: false,
    min: 1,
    integer: true,
    units: i18n('days'),
  }),
  researchDays: Value.number({
    name: i18n('Re-search After'),
    description: i18n(
      'cross-seed searches a torrent again only after this long. Must be at least 3 times the search interval.',
    ),
    default: 3,
    required: true,
    min: 1,
    integer: true,
    units: i18n('days'),
  }),
  maxAgeDays: Value.number({
    name: i18n('Only Search Torrents Added Within'),
    description: i18n(
      'Scheduled searches skip torrents cross-seed first saw longer ago than this. Must be 2 to 5 times Re-search After.',
    ),
    default: 14,
    required: true,
    min: 1,
    integer: true,
    units: i18n('days'),
  }),
  rssMinutes: Value.number({
    name: i18n('RSS Interval'),
    description: i18n(
      "How often cross-seed checks your indexers' RSS feeds for new releases matching what you have. Leave empty to turn RSS off.",
    ),
    default: 30,
    required: false,
    min: 10,
    max: 120,
    integer: true,
    units: i18n('minutes'),
  }),
  includeSingleEpisodes: Value.toggle({
    name: i18n('Include Single Episodes'),
    description: i18n(
      'Search for single TV episodes too, not only season packs and movies.',
    ),
    default: false,
  }),
  includeNonVideos: Value.toggle({
    name: i18n('Include Non-Video Torrents'),
    description: i18n(
      'Search for torrents without video files too, such as music, books and software.',
    ),
    default: false,
  }),
  linkedMatchMode: Value.select({
    name: i18n('Matching With Linking'),
    description: i18n(
      'Applies only while linking is on; without it cross-seed adds exact matches only. Flexible accepts matches whose file names differ. Partial also accepts matches missing small files, which qBittorrent then downloads.',
    ),
    default: 'flexible',
    values: {
      flexible: i18n('Flexible'),
      partial: i18n('Partial'),
    },
  }),
  seasonFromEpisodesPercent: Value.number({
    name: i18n('Season Packs From Episodes'),
    description: i18n(
      'Applies only while linking is on. cross-seed builds a season pack from the single episodes you have when it has at least this share of the episodes. Below 100% needs Partial matching. Leave empty to turn it off.',
    ),
    default: 100,
    required: false,
    min: 50,
    max: 100,
    integer: true,
    units: '%',
  }),
  fuzzySizePercent: Value.number({
    name: i18n('Size Tolerance'),
    description: i18n(
      'How much a candidate’s total size may differ from yours before cross-seed rejects it without downloading its torrent file.',
    ),
    default: 2,
    required: true,
    min: 0.1,
    max: 10,
    integer: false,
    step: 0.1,
    units: '%',
  }),
  searchLimit: Value.number({
    name: i18n('Searches Per Run'),
    description: i18n(
      'The most torrents one scheduled search covers. Leave empty for no limit.',
    ),
    default: 400,
    required: false,
    min: 1,
    integer: true,
  }),
  delaySeconds: Value.number({
    name: i18n('Delay Between Searches'),
    description: i18n(
      'Time between indexer searches. Raising it eases the load on your trackers.',
    ),
    default: 30,
    required: true,
    min: 30,
    max: 3600,
    integer: true,
    units: i18n('seconds'),
  }),
  maxDataDepth: Value.number({
    name: i18n('Folder Depth'),
    description: i18n(
      'Applies only with Cross-seed Folders. How many folder levels below a chosen folder cross-seed looks for releases.',
    ),
    default: 2,
    required: true,
    min: 1,
    max: 3,
    integer: true,
  }),
  duplicateCategories: Value.toggle({
    name: i18n('Duplicate Categories'),
    description: i18n(
      'Give each added torrent its own category, named after the original category with a .cross-seed suffix, instead of the original category.',
    ),
    default: false,
  }),
  blockList: Value.list(
    List.text(
      {
        name: i18n('Block List'),
        description: i18n(
          'Entries cross-seed never searches or matches, in its own type:value form, such as name:sample, category:music or tracker:example.org.',
        ),
      },
      { placeholder: 'name:sample' },
    ),
  ),
})

export const searchSettings = sdk.Action.withInput(
  'search-settings',

  async () => ({
    name: i18n('Search Settings'),
    description: i18n(
      'Choose what cross-seed searches for, how often, and how strictly it matches. Saving restarts cross-seed.',
    ),
    warning: null,
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  }),

  inputSpec,

  async ({ effects }) =>
    (await storeJson.read((s) => s.searchSettings).const(effects)) ?? null,

  async ({ effects, input }) => {
    const error = searchSettingsError(input)
    if (error) throw new Error(error)
    // Replaces the settings; a merge would keep removed block list entries.
    await storeJson.update(effects, (store) =>
      store ? { ...store, searchSettings: input } : null,
    )
    return null
  },
)
