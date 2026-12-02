/** Single source for every outbound and in-app link. Check each target before release. */
const env = import.meta.env
const REPO = (env.VITE_REPO_URL as string | undefined) || 'https://github.com/SannyDermawan/Oryn'
const SCAN = 'https://sepolia.arbiscan.io'

export const links = {
  home: '/',
  howItWorks: '/#how-it-works',
  proof: '/#proof',
  faq: '/#faq',
  app: '/app',
  tryExample: '/app?example=tasks',
  tryOrders: '/app?example=orders',
  paste: '/app?mode=paste',
  repo: REPO,
  readme: `${REPO}#readme`,
  sdkFindings: `${REPO}/blob/main/docs/SDK-FINDINGS.md`,
  evidence: `${REPO}/blob/main/docs/EVIDENCE.md`,
  changelog: `${REPO}/commits/main`,
  deployments: `${REPO}/blob/main/contracts/DEPLOYMENTS.md`,
  apiDoc: '/README.md',
  sdk: 'https://github.com/openminion/openminion',
  hackathon: 'https://docs.cortensor.network/community-and-ecosystem/hackathon/hackathon-5',
  dorahacks: 'https://dorahacks.io/hackathon/2418/detail',
  contract: `${SCAN}/address/0x5617cA05A778DD09d7181CDF016569036d454c0f`,
  deployTx: `${SCAN}/tx/0x0818ab4a37a3d1f33f1d0be6f20daac1268cc1189649dbf66e2b28308affd484`,
  receiptTx: `${SCAN}/tx/0x15e7bd24539f4223a43f507088255455f5505a17c97eb3eedb1595fcced0da53`,
} as const

/** Props for a link that leaves the site. */
export const ext = (href: string) => (href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})
