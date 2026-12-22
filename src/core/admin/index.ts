// Admin area (ARCHITECTURE §10): the template + prompt editor and the provider settings (T17).
export {
  bulkEditTemplates,
  listAdminTemplates,
  listImageProviderOptions,
  runAdminAction,
  runAdminQuery,
  saveTemplate,
  setFeaturedTemplates,
  setTemplatesFeatured,
  setTemplateActive,
  setTemplateOrder,
  deleteTemplate,
  deleteTemplates,
  setTemplatesSale,
  setTemplatesActive,
} from './templates'
export type {
  ActionResult,
  ActionValue,
  ActiveChangeOutcome,
  AdminTemplate,
  ApplyCoverRequest,
  BulkEditOutcome,
  BulkTaskOutcome,
  CoverTicket,
  CoverUploadRequest,
  FeaturedPlan,
  SaveTemplatePayload,
  TemplateAdminActions,
  TemplateOrderGroup,
} from './templates'
export { applyCover, createCoverUpload, publishStillCover, type ApplyCoverInput, type CoverDeps, type CoverUploadTicket } from './covers'
export { TemplatesEditor, type TemplatePreviewProps } from './templates-editor'
export {
  deleteTemplateCategory,
  listAdminCategories,
  reorderTemplateCategories,
  saveTemplateCategory,
  type AdminCategory,
  type CategoryAdminActions,
  type DeleteCategoryPayload,
  type SaveCategoryPayload,
} from './template-categories'
export { CategoriesPanel } from './template-categories-editor'
export { BundlesPanel, CaseStripPanel, HeroPanel, LocaleDisplayPanel, PickerSeriesProvider } from './locale-display-editor'
export { loadEditTemplateSettings, saveEditTemplate, type EditTemplateSettings, type SaveEditTemplateInput } from './edit-template'
export { EDIT_TEMPLATE_COPY, EditTemplateEditor } from './edit-template-editor'
export {
  activate as activateProvider,
  refreshProviderCapabilities,
  lookupProviderModel,
  lookupProviderPrice,
  removeProvider,
  runProviderAction,
  saveProvider,
  testProvider,
  type ProviderActionResult,
  type ProviderAdminActions,
  type ProviderCommandDeps,
  type SaveProviderInput,
} from './providers'
export { PROVIDERS_COPY, ProvidersEditor } from './providers-editor'
// The face-swap dry run beside the decision provider (ARCHITECTURE §5.1a, T81).
export { dryRunIdentityScreen, type DryRunResult } from './identity-dry-run'
export { IdentityDryRun } from './identity-dry-run-ui'
export { AdminPage, AdminShell, adminNavItems, EmptyState, SHELL_COPY, StatCard, type AdminNavItem } from './shell'
export {
  acknowledgePayment,
  listPurchases,
  listSubscriptions,
  loadAttentionIds,
  unacknowledgePayment,
  applyClawback,
  listCheckoutAttempts,
  loadRevenueStats,
  ORDERS_COPY,
  UNFINISHED_COPY,
  UnfinishedView,
  OrdersView,
  previewClawback,
  paymentSource,
  stripeDashboardUrl,
  usd,
  type AdminCheckoutAttempt,
  type AdminPurchase,
  type AdminSubscription,
  type AcknowledgeResult,
  type ClawbackPreview,
  type ClawbackResult,
  type RevenueStats,
} from './orders'
export { ClawbackButton, ClawbackStatus, type ClawbackActions } from './clawback-ui'
export { listAnnouncements, saveAnnouncement, setAnnouncementActive } from './announcements'
export { applyBlogCover, getAdminPost, listAdminPosts, requestBlogCoverUpload, savePost, setPostStatus, type SaveOutcome } from './blog'
export { BlogList, BLOG_COPY, emptyForm as emptyPostForm, PostEditor, toForm as postToForm, type BlogAdminActions } from './blog-editor'
export { ANNOUNCEMENTS_COPY, AnnouncementsEditor, type AnnouncementAdminActions } from './announcements-editor'
export { deleteFooterBadge, listFooterBadges, saveFooterBadge } from './footer-badges'
export { FOOTER_BADGES_COPY, FooterBadgesEditor, type FooterBadgeAdminActions } from './footer-badges-editor'
export { decodeCursor, encodeCursor, PAGE_SIZE, type Page } from './cursor'
export {
  accountLabel,
  adjustUserCredits,
  banUser,
  ledgerPage,
  loadUser,
  loadUserExtras,
  LOOKUP_PARAM,
  lookupHref,
  lookupUser,
  listSignupClusters,
  parseClusterWindow,
  unbanUser,
  batchAdjustCredits,
  batchSetBanned,
  setUserLabel,
  bindPartner,
  readReferrerDetail,
  searchPartners,
  type UserReferrer,
  type BindOutcome,
  type PartnerOption,
  hasListFilters,
  listUsers,
  loadUserDetail,
  pageItems,
  parseUserFilters,
  usersHref,
  type BatchOutcome,
  type LedgerEntry,
  type UserDetail,
  type UserDetailData,
  type UserExtras,
  type UserFilters,
  type UserListPage,
  type UserIdentity,
  type UserListRow,
} from './users'
export { identityLookup, loadUserIdentities, type AdminUserIdentity } from './user-identity'
export {
  costSummary,
  legacyEstimate,
  modelCosts,
  filtersHref,
  JOBS_COPY,
  JobsView,
  getJob,
  jobFiltersSchema,
  jobsCsv,
  listJobs,
  loadJobsSummary,
  resolveUserScope,
  listTemplateOptions,
  parseJobFilters,
  type AdminJob,
  type CostSummary,
  type JobFilters,
  type JobsPage,
  type UnitCost,
} from './jobs'
export {
  buildTodayItems,
  BusinessBand,
  DASHBOARD_DAYS,
  loadDashboardStats,
  loadTodoCounts,
  OVERVIEW_COPY,
  OverviewView,
  successRate,
  TodayBand,
  todayCount,
  todayTotal,
  type DashboardStats,
  type ModelUsage,
  type StatsWindow,
  type TodayCounts,
  type TodayItem,
  type TodayKey,
  type TodoCounts,
} from './overview'
export {
  SuspiciousView,
  USERS_COPY,
  UserDetailView,
  UserDialogHost,
  UserIdentityCell,
  LabelSaverProvider,
  UserLink,
  UsersListView,
  type UserAdminActions,
  type UserBatchActions,
  type UserDialogActions,
} from './users-ui'
export {
  compensateJob,
  compensateJobs,
  BATCH_COMPENSATE_MAX,
  type BatchCompensateResult,
  listStuckJobs,
  refundStuckJobs,
  viewWork,
  type Compensation,
  type RefundOutcome,
  type StuckJob,
  type WorkLinks,
} from './support'
export { JobActions, StuckJobsPanel, SUPPORT_COPY, type JobSupportActions, type RefundStuck } from './support-ui'
export { applyStripeReplay, previewStripeReplay, type ReplayDeps } from './replay'
export { REPLAY_COPY, ReplayPanel, type ReplayActions } from './replay-ui'
export {
  listFeatureSettings,
  saveFeatureAccess,
  setFeatureInvite,
  type FeatureAccessDeps,
  type FeatureAccessInput,
  type FeatureSetting,
} from './features'
export {
  FEATURES_COPY,
  FeatureGates,
  FeatureSection,
  FeaturesOverview,
  ChildCard,
  SiteSwitches,
  FoodPlatingCard,
  FoodTablewareCard,
  AppShellCard,
  ServiceWorkerCard,
  PosterPhotoCard,
  PartnerTierCard,
  SignupGiftCard,
  SignupLimitsCard,
  WISHLIST_SWITCH_COPY,
  type GallerySwitchKey,
  type GallerySwitchState,
  type WishlistSwitchState,
} from './features-editor'
export {
  loadSettingSwitch,
  loadPosterPhotoPrice,
  loadPartnerTier,
  loadSignupGift,
  loadSignupLimits,
  loadWishlistSwitch,
  saveSettingSwitch,
  savePosterPhotoPrice,
  savePartnerTier,
  saveSignupGiftRules,
  saveSignupLimits,
  saveWishlistSwitch,
  type SignupGiftRules,
  type SignupGiftState,
  type SignupLimits,
  type SystemSettingDeps,
  type WishlistSwitch,
  type WishlistSwitchInput,
} from './system-settings'
export {
  clearCostSettings,
  COSTS_CACHE_TAG,
  COSTS_COPY,
  COSTS_DAYS,
  CostsView,
  loadAdminKeyStatus,
  loadBills,
  loadProviderDailyCosts,
  loadOurDailyCosts,
  saveCostSettings,
  type CostKeyActions,
  type CostSettingsInput,
} from './costs'
export { parseFunnelDim, parsePageSort, parseRange, posthogOn, posthogProjectId, a7sConnected, type FunnelDim, type PageSort, type Range } from './analytics'
export { A7sFunnelsView, A7sTrafficView, ANALYTICS_COPY, AnalyticsView, DetailsView, parseTrafficTabs, parseView, PostHogOff, RangeTabs, Unconfigured, ViewTabs, type AnalyticsQuery } from './analytics-ui'
export { GROWTH_COPY, GrowthView, TrafficBand } from './growth-ui'
export { cheapestCreditUsd } from './insights'
export { INSIGHTS_COPY, InsightsPanel } from './insights-ui'
export {
  attachDisputeFile,
  createDisputeUpload,
  DISPUTES_COPY,
  isWaffoDispute,
  listDisputes,
  reconcileSubmitted,
  saveDisputeText,
  sendDueReminders,
  submitDispute,
  waffoLiveById,
  type DisputeListItem,
  type DisputeUploadTicket,
} from './disputes'
export { DisputeDetail, DisputesList, WaffoDisputeDetail, toCard, type DisputeActions, type DisputeCard } from './disputes-ui'
export { actOnExperiment, loadExperimentViews, saveExperiment, type ExperimentView } from './experiments'
export { EXPERIMENTS_COPY, ExperimentsEditor, type ExperimentAdminActions, type SurfaceChoices } from './experiments-ui'
