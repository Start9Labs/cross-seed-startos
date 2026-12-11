import { defaultSearchSettings, storeJson } from '../fileModels/store.json'
import { i18n } from '../i18n'
import { sdk } from '../sdk'
import { runAs, searchSettingsError } from '../utils'

const { InputSpec, List, Value } = sdk
const defaults = defaultSearchSettings()

const inputSpec = InputSpec.of({
  searchDays: Value.number({
    name: i18n('Search Interval'),
    description: i18n(
      'How often cross-seed searches your indexers for every eligible torrent. Leave empty to turn scheduled searches off.',
    ),
    default: defaults.searchDays,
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
    default: defaults.researchDays,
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
    default: defaults.maxAgeDays,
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
    default: defaults.rssMinutes,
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
    default: defaults.includeSingleEpisodes,
  }),
  includeNonVideos: Value.toggle({
    name: i18n('Include Non-Video Torrents'),
    description: i18n(
      'Include torrents whose share of non-video data exceeds Size Tolerance, such as music, books and software.',
    ),
    default: defaults.includeNonVideos,
  }),
  linkedMatchMode: Value.select({
    name: i18n('Matching With Linking'),
    description: i18n(
      'Applies only while cross-seed uses link folders. Flexible accepts matches whose file names differ. Partial also accepts some missing files and may resume the torrent to download them.',
    ),
    default: defaults.linkedMatchMode,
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
    default: defaults.seasonFromEpisodesPercent,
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
    default: defaults.fuzzySizePercent,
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
      'Maximum unique queries per indexer in a search run. Leave empty for no limit.',
    ),
    default: defaults.searchLimit,
    required: false,
    min: 1,
    integer: true,
  }),
  delaySeconds: Value.number({
    name: i18n('Delay Between Searches'),
    description: i18n(
      'Time between indexer searches. Raising it eases the load on your trackers.',
    ),
    default: defaults.delaySeconds,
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
    default: defaults.maxDataDepth,
    required: true,
    min: 1,
    max: 3,
    integer: true,
  }),
  duplicateCategories: Value.toggle({
    name: i18n('Duplicate Categories'),
    description: i18n(
      'Copy the original category with a .cross-seed suffix. Linked matches keep their link category and get a suffixed tag instead.',
    ),
    default: defaults.duplicateCategories,
  }),
  blockList: Value.list(
    List.text(
      {
        name: i18n('Block List'),
        description: i18n(
          'Rules for ignoring torrents or data, in cross-seed’s type:value format. For example, name:sample ignores releases with sample in the name.',
        ),
        default: defaults.blockList,
      },
      { placeholder: 'name:sample' },
    ),
  ),
  detailedLogs: Value.toggle({
    name: i18n('Detailed Logs'),
    description: i18n(
      'Show search filter reasons and debugging messages in the service logs.',
    ),
    warning: i18n(
      'Detailed logs can contain private tracker download links. Turn them off after troubleshooting and review logs before sharing them.',
    ),
    default: defaults.detailedLogs,
  }),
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

  async () => (await storeJson.read((s) => s.searchSettings).once()) ?? null,

  async ({ effects, input }) => {
    const error = searchSettingsError(input)
    if (error) throw new Error(error)
    if (input.blockList.length) {
      const asset = 'validate-block-list.mjs'
      const mountpoint = `/${asset}`
      await sdk.SubContainer.withTemp(
        effects,
        { imageId: 'cross-seed' },
        sdk.Mounts.of().mountAssets({
          subpath: asset,
          mountpoint,
          type: 'file',
        }),
        'validate-block-list',
        (sub) =>
          sub.execFail(['node', mountpoint], {
            user: runAs,
            cwd: '/',
            env: { CONFIG_DIR: '/tmp/cross-seed-validate' },
            input: JSON.stringify(input.blockList),
          }),
      )
    }
    // Replaces the settings; a merge would keep removed block list entries.
    await storeJson.update(effects, (store) =>
      store ? { ...store, searchSettings: input } : null,
    )
    return null
  },
)
