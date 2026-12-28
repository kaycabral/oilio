export {
  Money,
  MoneySchema,
  NonEmptyString,
  NonNegativeInt,
  OrgId,
  OrgIdSchema,
} from './value-objects'

export {
  CERTIFICATE_RENEWAL_NOTICE_DAYS,
  FISCAL_DOCUMENT_STATUSES,
  FISCAL_ORIGINS,
  FiscalDocument,
  FiscalDocumentStatus,
  NFCE_ENVIRONMENTS,
  NFSE_DOCUMENT_STATUSES,
  NFSE_SPECIAL_REGIMES,
  NfceEnvironment,
  NfceRegistryCheck,
  NfceSettings,
  NfseDocument,
  NfseDocumentStatus,
  NfseSettings,
  ProductFiscal,
  SCALE_CODE_LENGTHS,
  SCALE_VALUES,
  ServiceCodes,
  certificateDaysLeft,
  formatAccessKey,
  isValidStateRegistration,
} from './types/fiscal'

export {
  DifalRate,
  IE_INDICATORS,
  IeIndicator,
  NFE_CONTINGENCIES,
  NFE_DOCUMENT_STATUSES,
  NFE_PURPOSES,
  NfeContingency,
  NfeCorrection,
  NfeDocument,
  NfeDocumentStatus,
  NfePurpose,
  NfeSettings,
  ReturnedLine,
} from './types/nfe'

export {
  ACCESS_KINDS,
  AccessKind,
  InviteStatus,
  MembershipStatus,
  OPERATIONAL_STATUSES,
  OperationalStatus,
  VERTICALS,
  Vertical,
  canInviteMembers,
  canManageOrg,
  isOperational,
} from './types/enums'

export {
  ACTIVE_REGISTRATION_STATUS,
  CnaeActivity,
  CompanyProfile,
  CompanySize,
  INFORMAL_UNIT_FISCAL,
  TaxIdentity,
  TaxRegime,
  UnitFiscal,
  cnpjOrdem,
  cnpjRaiz,
  deriveCompanySize,
  deriveTaxRegime,
  groupUnitsByRaiz,
  isActiveRegistrationStatus,
  isCompany,
  isCompanyUnitFiscal,
  isMatrizCnpj,
  normalizeTaxId,
} from './types/tax'

export {
  summarizeCommissions,
  summarizeCommissionsByMember,
  summarizeCoveredAttendances,
} from './utils/commission-report'
export type {
  CommissionReportSummary,
  CommissionStatusSummary,
  CoveredAttendanceReport,
  CoveredAttendanceSummary,
  MemberCommissionSummary,
} from './utils/commission-report'

export {
  RESERVED_SLUGS,
  SLUG_HTML_PATTERN,
  SLUG_PATTERN,
  isReservedSlug,
  isValidSlug,
  slugify,
} from './types/slug'

export {
  BirthDateParseResult,
  Customer,
  StoredCustomer,
  formatBirthDate,
  parseBirthDate,
} from './types/customer'
export { INVITE_TTL_MS, Invite, InvitePii, StoredInvite } from './types/invite'
export {
  CommissionRule,
  MemberOperation,
  MemberOperationPii,
  MemberServiceCommission,
  StoredMemberOperation,
  memberOperationsForService,
} from './types/member-operation'
export {
  Membership,
  MembershipPermissions,
  canAccessUnit,
  defaultPermissionsForRole,
  membershipDocId,
  operatesCrossUnit,
  roleDescription,
  roleLabel,
} from './types/membership'
export {
  DEFAULT_NOTIFICATION_TEMPLATES,
  DISPATCHABLE_NOTIFICATION_TYPES,
  MessageTemplate,
  NOTIFICATION_TEMPLATE_PLACEHOLDERS,
  NotificationTemplateVars,
  defaultTemplateBody,
  isDispatchableType,
  renderNotificationTemplate,
} from './types/message-template'
export type { DispatchableNotificationType } from './types/message-template'
export {
  MANAGER_ONLY_NOTIFICATION_TYPES,
  allowedNotificationTypesForRole,
  canRoleSeeNotificationType,
  visibleNotificationTypesForRole,
} from './types/notification-permissions'
export {
  DEFAULT_ORG_BRANDING,
  ORG_DESCRIPTION_MAX,
  Org,
  OrgBranding,
  StoredOrg,
  isValidPublicHttpUrl,
  normalizeOrgBranding,
} from './types/org'
export { OrgLink, orgLinkDocPath } from './types/org-link'
export {
  Address,
  BusinessHours,
  CancellationPolicy,
  CompleteAddress,
  ConfirmationTemplates,
  DEFAULT_CANCELLATION_POLICY,
  DEFAULT_SLOT_MINUTES,
  DEFAULT_UNIT_FISCAL,
  DEFAULT_UNIT_TIMEZONE,
  DayHours,
  EMPTY_ADDRESS,
  EMPTY_AGENDA_CONFIG,
  EMPTY_BUSINESS_HOURS,
  HoursRange,
  MAX_CANCELLATION_NOTICE_MINUTES,
  MIN_CANCELLATION_NOTICE_MINUTES,
  RESERVED_UNIT_SLUGS,
  SLOT_MINUTES_OPTIONS,
  SlotMinutes,
  StoredUnit,
  UNIT_HOURS_MODES,
  Unit,
  UnitAgendaAlwaysOpen,
  UnitAgendaAppointment,
  UnitAgendaConfig,
  UnitAgendaFixed,
  UnitHoursMode,
  UnitPii,
  appointmentAgenda,
  dayHoursToRanges,
  isAddressComplete,
  isReservedUnitSlug,
  isUnitBookable,
  isValidCancellationNoticeMinutes,
  isValidSlotMinutes,
  isValidUnitSlug,
  normalizeCancellationPolicy,
  orgOffersPlans,
  slugifyUnitName,
  unitAllowsRetroactiveAppointments,
  unitBusinessHours,
  unitCancellationPolicySnapshot,
  unitSlotMinutes,
  unitUsesAgenda,
} from './types/unit'
export { User } from './types/user'
export {
  ROLE_SUBJECT_NOUN,
  anonymizedLabel,
  anonymizedSubjectCode,
  buildUserAnonymizationScrub,
  isAnonymized,
  resolveSubjectAvatar,
  resolveSubjectName,
} from './utils/anonymization'
export type {
  BlockedSubject,
  ResolveSubjectNameOpts,
  UserAnonymizationScrub,
} from './utils/anonymization'

export { SuggestedService, VERTICAL_DEFAULTS, VerticalDefaults } from './types/vertical-defaults'

export {
  AGENDA_BLOCK_KINDS,
  AgendaBlock,
  AgendaBlockKind,
  OneOffAgendaBlock,
  RecurringAgendaBlock,
} from './types/agenda-block'
export {
  APPOINTMENT_STATUSES,
  Appointment,
  AppointmentActorRole,
  AppointmentStatus,
  computeNoticeMinutes,
} from './types/appointment'
export {
  ATTRIBUTION_INTENTS,
  ATTRIBUTION_MAX_LEN,
  ATTRIBUTION_PARAM,
  Attribution,
  AttributionIntent,
  attributionForEvent,
  attributionFromParams,
  attributionToSearchParams,
  sanitizeAttributionValue,
} from './types/attribution'
export {
  CATALOG_ITEM_KINDS,
  CatalogItem,
  CatalogItemKind,
  CatalogProductItem,
  CatalogServiceItem,
  PublicCatalogItem,
  catalogItemTerms,
  catalogSearchFields,
  hasStartingPrice,
  isCatalogProduct,
  isCatalogService,
  normalizeCatalogItemKind,
  stockAt,
  toPublicCatalogItem,
  withStockAt,
} from './types/catalog-item'
export { CATEGORY_NAME_MAX, CATEGORY_NAME_MIN, Category } from './types/category'
export { CHARGE_STATUSES, Charge, ChargeStatus } from './types/charge'
export {
  Commission,
  LIQUIDATION_STATUSES,
  LiquidationStatus,
  liquidationStatusOf,
} from './types/commission'
export {
  FIXED_COST_CATEGORIES,
  FIXED_COST_DEFAULT_CATEGORY,
  FIXED_COST_NAME_MAX,
  FIXED_COST_NAME_MIN,
  FixedCost,
  FixedCostCategory,
  FixedCostOverride,
  isFixedCostCategory,
} from './types/fixed-cost'
export {
  GOAL_PERIOD_PATTERN,
  GOAL_TARGET_MIN_CENTS,
  Goal,
  GoalType,
  goalDocId,
  isValidGoalPeriod,
} from './types/goal'
export {
  DEFAULT_MEASURE_UNIT,
  MAX_ITEM_QUANTITY,
  MEASURE_UNITS,
  MEASURE_UNIT_NAME,
  MEASURE_UNIT_SYMBOL,
  MeasureUnit,
  QUANTITY_FRACTION_DIGITS,
  allowsFraction,
  formatQuantity,
  formatQuantityWithUnit,
  measureUnitOf,
  normalizeItemQuantity,
  parseQuantityInput,
  roundQuantity,
} from './types/measure-unit'
export {
  ORDER_COVERAGES,
  ORDER_ITEM_KINDS,
  ORDER_STATUSES,
  Order,
  OrderCoverage,
  OrderItem,
  OrderItemKind,
  OrderStatus,
  PAYMENT_METHODS,
  PaymentMethod,
  coverageOf,
} from './types/order'
export {
  SERVICE_PRICE_VISIBILITIES,
  ServicePriceVisibility,
  normalizeServicePriceVisibility,
  normalizeServicePublicVisible,
} from './types/service'
export {
  SUBSCRIPTION_STATUSES,
  SUBSCRIPTION_STATUS_LABEL,
  Subscription,
  SubscriptionPeriod,
  SubscriptionPlanSnapshot,
  SubscriptionStatus,
} from './types/subscription'
export {
  AllowedTimeScope,
  BILLING_CYCLES,
  BillingCycle,
  BookingLimits,
  SubscriptionPlan,
  UsageLimit,
} from './types/subscription-plan'

export {
  CASH_MOVEMENT_KINDS,
  CashMovement,
  CashMovementDirection,
  CashMovementKind,
} from './types/cash-movement'
export {
  EXPENSE_CATEGORY_NAME_MAX,
  EXPENSE_CATEGORY_NAME_MIN,
  ExpenseCategory,
} from './types/expense-category'
export {
  LEDGER_BEHAVIORS,
  LEDGER_LINKS,
  LEDGER_NATURES,
  LEDGER_SOURCES,
  LedgerBehavior,
  LedgerEntry,
  LedgerLink,
  LedgerNature,
  LedgerSource,
} from './types/ledger'
export { buildCashMovementsCsv } from './utils/cash-movement-csv'
export {
  computeMovementTotals,
  getMovementDirection,
  isCashPaymentMethod,
} from './utils/cash-register'
export type { CashMovementTotals } from './utils/cash-register'
export {
  GOOGLE_REVIEW_URL_MAX_LENGTH,
  buildGoogleReviewMessage,
  parseGoogleReviewUrl,
  type GoogleReviewUrlResult,
} from './utils/google-review'
export { classifyFixedCost, classifyLedger, recognizedSaleRevenueCents } from './utils/ledger'
export type { ClosedOrderFact, FixedCostFact, LedgerFact, OrderReopenedFact } from './utils/ledger'

export {
  assertValidTimezone,
  fromOrgTime,
  getOrgDayBoundsUtc,
  getTodayInOrgTz,
  isValidTimezone,
  shiftDateInOrgTz,
  toOrgTime,
} from './utils/timezone'
export type { OrgTime } from './utils/timezone'

export {
  UF_TO_TZ,
  inferTimezoneFromAddress,
  resolveOrgTimezoneFromAddress,
} from './utils/timezone-br'

export { getBlockSegmentsForDay } from './utils/agenda-blocks'
export type { BlockSegment } from './utils/agenda-blocks'

export { computeAvailabilityForDay, groupAvailabilityByLocalTime } from './utils/availability'
export type {
  AvailabilityRow,
  AvailabilitySlot,
  ComputeAvailabilityInput,
} from './utils/availability'

export { isStartAtOnGrid } from './utils/slot-grid'
export type { SlotGridInput } from './utils/slot-grid'

export { canCustomerCancelAppointment } from './utils/self-cancel'
export type { SelfCancelCheck } from './utils/self-cancel'

export {
  isAdvanceBookingAllowed,
  isDayOfWeekAllowed,
  isHourRangeAllowed,
  isInstantWithinTimeScope,
  isValidTimeScopeHHmm,
  mergeAllowedTimeScopes,
} from './utils/time-scope'

export { isBookingLimitsUnrestricted, mergeBookingLimits } from './utils/booking-limits'

export {
  accrueCommissionForItem,
  computeCommissionAmountCents,
  computeItemLineTotal,
  computeOrderTotals,
  coveredItemQuantity,
  coveredServiceQuantity,
  hasSaleItem,
  isOrderEditable,
  reachesCommissionMin,
  resolveItemCommission,
  stockDecrementTargets,
  withLineTotal,
  type ItemCommission,
} from './utils/order'
export type { CommissionAccrual, OrderTotals } from './utils/order'

export {
  findAppointmentConflicts,
  intervalsOverlap,
  occupiedInterval,
} from './utils/appointment-overlap'
export type {
  AppointmentConflict,
  AppointmentForOverlap,
  AppointmentInterval,
} from './utils/appointment-overlap'
export {
  DISCOUNT_MODES,
  MAX_DISCOUNT_PERCENT,
  formatPercent,
  parsePercentInput,
  percentDiscountCents,
} from './utils/discount'
export type { DiscountMode } from './utils/discount'
export { matchesSearch, normalizeSearch, searchWords } from './utils/search'

export {
  isItemCoveredBySubscription,
  isItemCoveredWithBalance,
  type SubscriptionCoverageEntry,
} from './utils/subscription-coverage'

export {
  DEFAULT_WHATSAPP_TEMPLATES,
  renderWhatsappTemplate,
  resolveWhatsappTemplates,
} from './utils/whatsapp'
export type {
  WhatsappTemplateKind,
  WhatsappTemplateVars,
  WhatsappTemplates,
} from './utils/whatsapp'

export {
  addMonthsUtc,
  computeBillingPeriod,
  computeNextChargeDate,
  isUsageLimitReached,
  remainingUsage,
} from './utils/billing'

export * from './subscription-self-cancel'
export {
  WEEKDAYS,
  getBusinessHoursForDay,
  getWeekdayInOrgTz,
  hhmmToMinutes,
  isBusinessHoursConfigured,
  isUnitPubliclyLive,
  isValidHHmm,
  minutesToHHmm,
  unitHasAddressAndHours,
  unitHasUsableHours,
  validateHoursRange,
} from './utils/business-hours'
export type { Weekday } from './utils/business-hours'

export { buildPlanSnapshot } from './utils/plan-snapshot'

export { lawfulPriceCents } from './utils/lawful-price'
export { finalPriceProblem, isPricePending, withFinalPrice } from './utils/starting-price'

export { Notification, NotificationSource, NotificationType } from './types/notification'
export {
  isActiveMembershipStatus,
  isActiveOrderStatus,
  isActiveSubscriptionStatus,
  isFutureScheduledAppointment,
} from './utils/active-reference'
export { deriveOperationalStatus, type OperationalInputs } from './utils/operational-status'
