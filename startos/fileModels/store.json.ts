import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

const nullableNumber = (value: number | null) =>
  z.number().nullable().catch(value)

const searchSettingsShape = z.looseObject({
  searchDays: nullableNumber(1),
  researchDays: z.number().catch(3),
  maxAgeDays: z.number().catch(14),
  rssMinutes: nullableNumber(30),
  includeSingleEpisodes: z.boolean().catch(false),
  includeNonVideos: z.boolean().catch(false),
  linkedMatchMode: z.enum(['flexible', 'partial']).catch('flexible'),
  seasonFromEpisodesPercent: nullableNumber(100),
  fuzzySizePercent: z.number().catch(2),
  searchLimit: nullableNumber(400),
  delaySeconds: z.number().catch(30),
  duplicateCategories: z.boolean().catch(false),
  blockList: z.array(z.string()).catch([]),
  maxDataDepth: z.number().catch(3),
  detailedLogs: z.boolean().catch(false),
})

export type SearchSettings = z.infer<typeof searchSettingsShape>

/** Search defaults from cross-seed 6.13.9's config template, except Folder Depth 3 for category folders. */
export const defaultSearchSettings = () => searchSettingsShape.parse({})

const shape = z.looseObject({
  apiKey: z.string(),
  // Last indexer set read from Prowlarr; kept while Prowlarr is unreachable.
  prowlarrIndexers: z
    .array(z.looseObject({ id: z.number(), name: z.string() }))
    .catch([]),
  linking: z.boolean().catch(false),
  searchSettings: searchSettingsShape.catch(defaultSearchSettings),
  // Empty searches every torrent in qBittorrent.
  searchFolders: z
    .array(
      z.looseObject({
        volumeId: z.string(),
        subfolder: z.string().nullable().catch(null),
      }),
    )
    .catch([]),
})

export const storeJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: '/store.json' },
  shape,
)
