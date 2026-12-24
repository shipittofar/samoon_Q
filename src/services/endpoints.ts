export const ENDPOINTS = {
  // Public (unauthenticated marketplace surfaces)
  PUBLIC: {
    DISCOVER: '/public/discover/',
  },

  // Phase L4 — server-side routing proxy (provider keys stay on the backend)
  GEO: {
    ROUTE: '/geo/route/',
  },

  // Auth
  AUTH: {
    LOGIN: '/auth/password-login/',
    PASSWORD_PHONE_LOGIN: '/auth/password-login/',
    REGISTER: '/auth/register/',
    LOGOUT: '/auth/logout/',
    REFRESH: '/auth/token/refresh/',
    ME: '/auth/me/',
    ME_PERMISSIONS: '/auth/me/permissions/',
    ME_EFFECTIVE_PERMISSIONS: '/auth/me/effective-permissions/',
    FORGOT_PASSWORD: '/auth/forgot-password/',
    RESET_PASSWORD: '/auth/reset-password/',
    VERIFY_OTP: '/auth/verify-otp/',
    SEND_OTP: '/auth/send-otp/',
    SWITCH_TENANT: '/authorization/switch-tenant/',
    SWITCH_BRANCH: '/authorization/switch-branch/',
    CHANGE_PASSWORD: '/auth/change-password/',
    VERIFY_EMAIL_REQUEST: '/auth/verify-email/request/',
    VERIFY_EMAIL_CONFIRM: '/auth/verify-email/confirm/',
  },

  // Menu
  MENU: {
    CATEGORIES: '/menu/categories/',
    CATEGORY: (id: string) => `/menu/categories/${id}/`,
    UPDATE_CATEGORY: (branchId: string, id: string) => `/menu/update-categories/${branchId}/categories/${id}/`,
    DELETE_CATEGORY: (branchId: string, id: string) => `/menu/delete-categories/${branchId}/categories/${id}/`,
    CONSOLE_CATEGORY: (branchId: string) => `/menu/console-menu/categories/${branchId}/`,
    ITEMS: '/menu/items/',
    PUBLIC_ITEMS: (branchId: string) => `/menu/items/branches/${branchId}/`,
    CONSOLE_CREATE_ITEMS: `/menu/console-menu/create-items/`,
    CONSOLE_ITEMS: (branchId: string) => `/menu/console-menu/items/${branchId}/`,
    ITEM: (id: string) => `/menu/items/${id}/`,
    CONSOLE_ITEM: (branchId: string) => `/menu/console-menu/items/${branchId}/`,
    ITEM_BY_SLUG: (slug: string) => `/menu/items/${slug}/`,
    QR: (branchId: string) => `/menu/branches/${branchId}/qr/`,
    QR_ENABLE: (branchId: string) => `/menu/branches/${branchId}/qr/enable/`,
    QR_DISABLE: (branchId: string) => `/menu/branches/${branchId}/qr/disable/`,
    QR_REGENERATE: (branchId: string) => `/menu/branches/${branchId}/qr/regenerate/`,
    QR_DESTINATION: (branchId: string) => `/menu/branches/${branchId}/qr/destination/`,
    AVAILABLE_TAGS: (branchId: string) => `/menu/branches/${branchId}/available-tags/`,
    AVAILABLE_INGREDIENTS: (branchId: string) => `/menu/branches/${branchId}/available-ingredients/`,
    CONSOLE_TAGS: (branchId: string) => `/menu/branches/${branchId}/tags/`,
    CONSOLE_TAG: (branchId: string, id: number | string) => `/menu/branches/${branchId}/tags/${id}/`,
    FEATURED: '/menu/items/featured/',
    POPULAR: '/menu/items/popular/',
    SEARCH: '/menu/items/search/',
    RELATED: (id: string) => `/menu/items/${id}/related/`,
    EXTRA_GROUPS: '/menu/extra-groups/',
    CONSOLE_EXTRA_GROUPS: (branchId: string) => `/menu/console-menu/extra-groups/${branchId}/`,
    EXTRA_GROUP: (id: string) => `/menu/extra-groups/${id}/`,
    EXTRAS: '/menu/extras/',
    EXTRA: (id: string) => `/menu/extras/${id}/`,
  },

  // Orders
  ORDERS: {
    LIST: '/orders/',
    CONSOLE_ORDER_TENANT_BRANCH_LIST: (tenantId: string, branchId: string) =>
      `/orders/console-orders/tenants/${tenantId}/branches/${branchId}/`,
    CONSOLE_ORDER_TENANT_BRANCHES_LIST: (tenantId: string) =>
      `/orders/console-orders/tenants/${tenantId}/branches/`,
    CONSOLE_PENDING_COUNT: (tenantId: string, branchId: string) =>
      `/orders/console-orders/tenants/${tenantId}/branches/${branchId}/pending-count/`,
    CONSOLE_REFUNDS_DUE: (tenantId: string) =>
      `/orders/console-orders/tenants/${tenantId}/refunds-due/`,
    CONSOLE_CUSTOMERS: (tenantId: string) =>
      `/orders/console-orders/tenants/${tenantId}/customers/`,
    CONSOLE_CUSTOMER: (tenantId: string, userId: string) =>
      `/orders/console-orders/tenants/${tenantId}/customers/${userId}/`,
    CONSOLE_CUSTOMER_REVIEWS: (tenantId: string, userId: string) =>
      `/orders/console-orders/tenants/${tenantId}/customers/${userId}/reviews/`,
    /** Orders taken by staff (waiter / cashier). */
    STAFF_TAKE: (tenantId: string, branchId: string) =>
      `/orders/console-orders/tenants/${tenantId}/branches/${branchId}/take/`,
    STAFF_FIND_CUSTOMER: (tenantId: string, branchId: string) =>
      `/orders/console-orders/tenants/${tenantId}/branches/${branchId}/find-customer/`,
    /** The kitchen display queue: accepted, preparing and ready orders (kitchen.view or orders.view). */
    KITCHEN_QUEUE: (tenantId: string, branchId: string) =>
      `/orders/console-orders/tenants/${tenantId}/branches/${branchId}/kitchen/`,
    /** Start, finish or reset dishes; answers with the queue (kitchen.manage or orders.manage). */
    KITCHEN_ITEMS: (tenantId: string, branchId: string) =>
      `/orders/console-orders/tenants/${tenantId}/branches/${branchId}/kitchen/items/`,
    /** Timing and batch settings of the kitchen (GET kitchen.view; PATCH kitchen.manage). */
    KITCHEN_SETTINGS: (tenantId: string, branchId: string) =>
      `/orders/console-orders/tenants/${tenantId}/branches/${branchId}/kitchen/settings/`,
    /** The live operations board: open orders, today's reservations and counts (operations.view). */
    LIVE_BOARD: (tenantId: string, branchId: string) =>
      `/orders/console-orders/tenants/${tenantId}/branches/${branchId}/live/`,
    /** One order for the console (staff with orders.view at its branch). */
    CONSOLE_DETAIL: (orderId: string) => `/orders/console-orders/${orderId}/`,
    STAFF_ADD_ITEMS: (orderId: string) => `/orders/console-orders/${orderId}/items/`,
    STAFF_PAID: (orderId: string) => `/orders/console-orders/${orderId}/paid/`,
    STAFF_PAYMENTS: (orderId: string) => `/orders/console-orders/${orderId}/payments/`,
    STAFF_REFUNDS: (orderId: string) => `/orders/console-orders/${orderId}/refunds/`,
    CREATE: '/orders/',
    DETAIL: (id: string) => `/orders/${id}/`,
    CANCEL: (id: string) => `/orders/${id}/cancel/`,
    REORDER: (id: string) => `/orders/${id}/reorder/`,
    TRACK: (id: string) => `/orders/${id}/track/`,
    VALIDATE_DISCOUNT: '/orders/validate-discount/',
    STATUS: (id: string) => `/orders/${id}/status/`,
  },

  // Payments (P4.1 — Stripe PaymentIntent)
  PAYMENTS: {
    CREATE_INTENT: '/payments/create-intent/',
    CONFIRM: '/payments/confirm/',
  },

  FLOOR_PLANS: {
    PUBLIC: (branchId: string) => `/floor-plans/branches/${branchId}/`,
    CONSOLE_BRANCHES: (tenantId: string) => `/floor-plans/console/tenants/${tenantId}/`,
    CONSOLE_LAYOUT: (tenantId: string, branchId: string) => `/floor-plans/console/tenants/${tenantId}/branches/${branchId}/`,
    CONSOLE_COPY: (tenantId: string, branchId: string) => `/floor-plans/console/tenants/${tenantId}/branches/${branchId}/copy/`,
    CONSOLE_QR_CODES: (tenantId: string, branchId: string) =>
      `/floor-plans/console/tenants/${tenantId}/branches/${branchId}/qr-codes/`,
    CONSOLE_QR_REGENERATE: (tenantId: string, branchId: string, tableId: string) =>
      `/floor-plans/console/tenants/${tenantId}/branches/${branchId}/tables/${tableId}/qr-code/regenerate/`,
    PUBLIC_TABLE: (tableId: string) => `/floor-plans/tables/${tableId}/`,
    CONSOLE_LIVE: (tenantId: string, branchId: string) =>
      `/floor-plans/console/tenants/${tenantId}/branches/${branchId}/live/`,
    CONSOLE_STATS: (tenantId: string, branchId: string) =>
      `/floor-plans/console/tenants/${tenantId}/branches/${branchId}/stats/`,
    CONSOLE_TIMELINE: (tenantId: string, branchId: string) =>
      `/floor-plans/console/tenants/${tenantId}/branches/${branchId}/timeline/`,
    CONSOLE_DEFAULTS: '/floor-plans/console/defaults/',
    PLATFORM_DEFAULTS: '/floor-plans/platform-defaults/',
  },

  // Reservations
  APPOINTMENTS: {
    MINE: '/appointments/',
    CATALOG: (branchId: string) => `/appointments/branches/${branchId}/catalog/`,
    AVAILABLE_TIMES: '/appointments/available-times/',
    CANCEL: (id: string) => `/appointments/${id}/cancel/`,
    RESCHEDULE: (id: string) => `/appointments/${id}/reschedule/`,
    STATUS: (id: string) => `/appointments/${id}/status/`,
    CONSOLE_LIST: (tenantId: string) => `/appointments/console/tenants/${tenantId}/`,
    PROVIDERS: (tenantId: string, branchId: string) => `/appointments/console/tenants/${tenantId}/branches/${branchId}/providers/`,
    PROVIDER: (tenantId: string, branchId: string, id: string) =>
      `/appointments/console/tenants/${tenantId}/branches/${branchId}/providers/${id}/`,
    SETTINGS: (tenantId: string, branchId: string) => `/appointments/console/tenants/${tenantId}/branches/${branchId}/settings/`,
  },
  RESERVATIONS: {
    LIST: '/reservations/',
    CREATE: '/reservations/',
    DETAIL: (id: string) => `/reservations/${id}/`,
    CANCEL: (id: string) => `/reservations/${id}/cancel/`,
    CONFIRM: (id: string) => `/reservations/${id}/confirm/`,
    STATUS: (id: string) => `/reservations/${id}/status/`,
    DURATION: (id: string) => `/reservations/${id}/duration/`,
    RESCHEDULE: (id: string) => `/reservations/${id}/reschedule/`,
    CONSOLE_LIST: (tenantId: string) => `/reservations/console-reservations/tenants/${tenantId}/`,
    CONSOLE_DETAIL: (tenantId: string, id: string) =>
      `/reservations/console-reservations/tenants/${tenantId}/${id}/`,
    CONSOLE_PENDING_COUNT: (tenantId: string, branchId: string) =>
      `/reservations/console-reservations/tenants/${tenantId}/branches/${branchId}/pending-count/`,
    AVAILABLE_SLOTS: '/reservations/available-slots/',
    AVAILABLE_TABLES: '/reservations/available-tables/',
    CHANGE_SLOTS: (id: string) => `/reservations/${id}/change-slots/`,
    CHANGE_TABLES: (id: string) => `/reservations/${id}/change-tables/`,
    CONSOLE_TABLES: (tenantId: string, id: string) =>
      `/reservations/console-reservations/tenants/${tenantId}/${id}/tables/`,
    CONSOLE_WALK_INS: (tenantId: string, branchId: string) =>
      `/reservations/console-reservations/tenants/${tenantId}/branches/${branchId}/walk-ins/`,
    WAITLIST: '/reservations/waitlist/',
    WAITLIST_LEAVE: (id: string) => `/reservations/waitlist/${id}/leave/`,
    CONSOLE_WAITLIST: (tenantId: string, branchId: string) =>
      `/reservations/console-reservations/tenants/${tenantId}/branches/${branchId}/waitlist/`,
    CONSOLE_WAITLIST_ACTION: (tenantId: string, id: string, action: 'call' | 'seat' | 'book' | 'remove') =>
      `/reservations/console-reservations/tenants/${tenantId}/waitlist/${id}/${action}/`,
    QR: (branchId: string) => `/reservations/branches/${branchId}/qr/`,
    QR_ENABLE: (branchId: string) => `/reservations/branches/${branchId}/qr/enable/`,
    QR_DISABLE: (branchId: string) => `/reservations/branches/${branchId}/qr/disable/`,
    QR_REGENERATE: (branchId: string) => `/reservations/branches/${branchId}/qr/regenerate/`,
    QR_DESTINATION: (branchId: string) => `/reservations/branches/${branchId}/qr/destination/`,
  },

  // Branches
  BRANCHES: {
    LIST: '/branches/',
    DETAIL: (id: string) => `/branches/${id}/`,
    NEARBY: '/branches/nearby/',
    // P7.3 — Branch Management
    GET: (id: string) => `/tenants/branches/${id}/`,
    CREATE: '/branches/',
    CONSOLE_CREATE: (tenantId: string) => `/branches/console-branches/tenants/${tenantId}/create/`,
    UPDATE: (id: string) => `/branches/${id}/`,
    ACTIVATE: (id: string) => `/branches/${id}/activate/`,
    DEACTIVATE: (id: string) => `/branches/${id}/deactivate/`,
    MAINTENANCE: (id: string) => `/branches/${id}/maintenance/`,
    ASSIGN_MANAGER: (id: string) => `/branches/${id}/manager/`,
    METRICS: (id: string) => `/branches/${id}/metrics/`,
    CONSOLE_METRICS: (id: string) => `/branches/console-branches/${id}/metrics/`,
    DELETE: (id: string) => `/branches/${id}/`,
    CONSOLE_DELETE: (branchId: string) => `/branches/console-branches/branches/${branchId}/delete/`,
    SET_DEFAULT: (id: string) => `/branches/${id}/default/`,
    QR: (id: string) => `/branches/${id}/qr/`,
    QR_ENABLE: (id: string) => `/branches/${id}/qr/enable/`,
    QR_DISABLE: (id: string) => `/branches/${id}/qr/disable/`,
    QR_REGENERATE: (id: string) => `/branches/${id}/qr/regenerate/`,
    QR_DESTINATION: (id: string) => `/branches/${id}/qr/destination/`,
  },

  // Notifications
  NOTIFICATIONS: {
    LIST: '/notifications/',
    MARK_READ: (id: string) => `/notifications/${id}/read/`,
    MARK_ALL_READ: '/notifications/read-all/',
    DELETE: (id: string) => `/notifications/${id}/`,
    REGISTER_DEVICE: '/notifications/register-device/',
  },

  // Serviceability (delivery zone / branch assignment)
  SERVICEABILITY: {
    CHECK: '/users/addresses/check-serviceability/',
  },

  // Users
  USERS: {
    PROFILE: '/users/profile/',
    // UPDATE_PROFILE: '/users/profile/',
    UPDATE_PROFILE: '/auth/profile/update/',
    // AVATAR_UPLOAD: '/users/avatar/',
    AVATAR_UPLOAD: '/auth/profile/avatar/',
    ADDRESSES: '/users/addresses/',
    ADDRESS: (id: string) => `/users/addresses/${id}/`,
    ADDRESS_RESTORE: (id: string) => `/users/addresses/${id}/restore/`,
    ADDRESS_SET_DEFAULT: (id: string) => `/users/addresses/${id}/set-default/`,
    ADDRESS_SUGGESTIONS: '/users/addresses/suggestions/',
    ADDRESS_REVERSE_GEOCODE: '/users/addresses/reverse-geocode/',
    FAVORITES: '/users/favorites/',
    FAVORITES_SYNC: '/users/favorites/sync/',
    FAVORITE: (menuItemId: string) => `/users/favorites/${menuItemId}/`,
  },

  // Tenants (Phase 1A — P1A.1 / P6.14 — Provisioning / P6.15 — Management)
  TENANTS: {
    /**
     * Canonical tenant detail — GET /tenants/{tenantId}/.
     * Backend requires the tenant UUID (or mock canonical id). Never pass a URL slug.
     * Public slug → id: GET /public/discover/ (existing catalog), then this endpoint.
     */
    DETAIL_BY_ID: (tenantId: string) => `/tenants/${tenantId}/`,
    /** Pre-existing Host-based helper; not used for public path slug resolution. */
    CURRENT: '/tenants/current/',
    LIST: '/tenants/',
    CONSOLE_LIST: '/tenants/console-tenants/',
    /** Tenants owned by the current user — includes inactive. */
    ME: '/tenants/me/',
    PROVISION: '/tenants/provision/',
    CLONE: '/tenants/clone/',
    ACTIVATE: (tenantId: string) => `/tenants/${tenantId}/activate/`,
    BRANCHES: (tenantId: string) => `/tenants/${tenantId}/branches/`,
    BRANCH_DETAIL: (tenantId: string, branchId: string) =>
      `/tenants/${tenantId}/branches/${branchId}/`,
    SUSPEND: (tenantId: string) => `/tenants/${tenantId}/suspend/`,
    ARCHIVE: (tenantId: string) => `/tenants/${tenantId}/archive/`,
    SETTINGS: (tenantId: string) => `/tenants/${tenantId}/settings/`,
    CLASSIFICATION: (tenantId: string) => `/tenants/${tenantId}/classification/`,
    MEDIA: (tenantId: string) => `/tenants/${tenantId}/`,
    TRANSFER_OWNERSHIP: (tenantId: string) => `/tenants/${tenantId}/transfer-ownership/`,
    QR: (tenantId: string) => `/tenants/${tenantId}/qr/`,
    QR_ENABLE: (tenantId: string) => `/tenants/${tenantId}/qr/enable/`,
    QR_DISABLE: (tenantId: string) => `/tenants/${tenantId}/qr/disable/`,
    QR_REGENERATE: (tenantId: string) => `/tenants/${tenantId}/qr/regenerate/`,
    QR_DESTINATION: (tenantId: string) => `/tenants/${tenantId}/qr/destination/`,
  },

  // Reviews (menu-item level)
  REVIEWS: {
    CREATE: '/reviews/',
    LIST: '/reviews/',
    ITEM_REVIEWS: (itemId: string) => `/menu/items/${itemId}/reviews/`,
  },

  UPLOADS: {
    INITIATE: '/uploads/initiate/',
    COMPLETE: (assetId: string) => `/uploads/${assetId}/complete/`,
    STATUS: (assetId: string) => `/uploads/${assetId}/`,
    CANCEL: (assetId: string) => `/uploads/${assetId}/cancel/`,
  },

  // Website Builder (P8.8.6)
  WEBSITE_BUILDER: {
    LAYOUT: (tenantId: string) => `/tenants/${tenantId}/website/layout/`,
    PUBLISH: (tenantId: string) => `/tenants/${tenantId}/website/publish/`,
    RESTORE: (tenantId: string, versionId: string) => `/tenants/${tenantId}/website/versions/${versionId}/restore/`,
    VERSIONS: (tenantId: string) => `/tenants/${tenantId}/website/versions/`,
    BRANCH_OVERRIDES: (tenantId: string, branchId: string) => `/tenants/${tenantId}/branches/${branchId}/website/overrides/`,
    MEDIA_UPLOAD: (tenantId: string) => `/tenants/${tenantId}/website/media/`,
  },

  // Currencies and superuser-managed exchange rates (backend currencies app).
  CURRENCIES: {
    LIST: '/currencies/',
    DETAIL: (code: string) => `/currencies/${code}/`,
    HISTORY: '/currencies/history/',
  },

  // Platform-level overrides of Platform Configuration fields (src/config).
  PLATFORM_CONFIG: {
    OVERRIDES: '/platform/config/',
    HISTORY: '/platform/config/history/',
    TENANT: (tenantId: string) => `/tenants/${tenantId}/config/`,
  },

  PLATFORM_HOMEPAGE: {
    HERO: '/platform/homepage/hero/',
    MEDIA_UPLOAD: '/platform/homepage/hero/media/',
  },

  // Site footer (public read; platform superusers save / reset)
  SITE_FOOTER: '/platform/footer/',
  // Suggested special requests on the reservation page (public read; superusers save / reset)
  RESERVATION_REQUEST_PRESETS: '/platform/reservation-requests/',

  // Upload and storage settings (superusers) and the upload rules in use (public)
  STORAGE_SETTINGS: '/platform/storage/',
  STORAGE_CONNECTION_TEST: '/platform/storage/test/',
  STORAGE_KEYS: '/platform/storage/keys/',
  STORAGE_CORS: '/platform/storage/cors/',
  UPLOAD_POLICIES: '/platform/upload-policies/',

  // Business Reviews (tenant/branch level — P8.8.5)
  BUSINESS_REVIEWS: {
    LIST: (tenantId: string) => `/tenants/${tenantId}/reviews/`,
    RATING: (tenantId: string) => `/tenants/${tenantId}/reviews/rating/`,
    BRANCH_RATING: (tenantId: string, branchId: string) => `/tenants/${tenantId}/branches/${branchId}/reviews/rating/`,
    CREATE: (tenantId: string) => `/tenants/${tenantId}/reviews/`,
    DETAIL: (tenantId: string, reviewId: string) => `/tenants/${tenantId}/reviews/${reviewId}/`,
    REPLY: (tenantId: string, reviewId: string) => `/tenants/${tenantId}/reviews/${reviewId}/reply/`,
    HELPFUL: (tenantId: string, reviewId: string) => `/tenants/${tenantId}/reviews/${reviewId}/helpful/`,
    MODERATE: (tenantId: string, reviewId: string) => `/tenants/${tenantId}/reviews/${reviewId}/moderate/`,
    PHOTO: (tenantId: string, reviewId: string, photoId: string) => `/tenants/${tenantId}/reviews/${reviewId}/photos/${photoId}/`,
    ANALYTICS: (tenantId: string) => `/tenants/${tenantId}/reviews/analytics/`,
    EXTERNAL: (tenantId: string) => `/tenants/${tenantId}/reviews/external/`,
  },

  // Table
  TABLE: {
    INFO: (tableId: string) => `/tables/${tableId}/`,
    ORDER: (tableId: string) => `/tables/${tableId}/order/`,
  },

  // Loyalty club (phase 3): points per business, earned on the server only
  // The customer's day route, kept on the server only for its alerts.
  DAY_ROUTE: '/day-route/',
  LOYALTY: {
    MINE: '/loyalty/mine/',
    CLUB: (tenantId: string) => `/loyalty/tenants/${tenantId}/`,
    TRANSACTIONS: (tenantId: string) => `/loyalty/tenants/${tenantId}/transactions/`,
    REDEEM: (tenantId: string, rewardId: string) => `/loyalty/tenants/${tenantId}/rewards/${rewardId}/redeem/`,
    GIVE_BACK: (redemptionId: string) => `/loyalty/redemptions/${redemptionId}/give-back/`,
    PROGRAM: (tenantId: string) => `/loyalty/console/tenants/${tenantId}/program/`,
    STATS: (tenantId: string) => `/loyalty/console/tenants/${tenantId}/stats/`,
    REWARDS: (tenantId: string) => `/loyalty/console/tenants/${tenantId}/rewards/`,
    REWARD: (tenantId: string, rewardId: string) => `/loyalty/console/tenants/${tenantId}/rewards/${rewardId}/`,
    CODE_LOOKUP: (tenantId: string) => `/loyalty/console/tenants/${tenantId}/codes/lookup/`,
    CODE_USE: (tenantId: string, redemptionId: string) => `/loyalty/console/tenants/${tenantId}/codes/${redemptionId}/use/`,
    MEMBERS: (tenantId: string) => `/loyalty/console/tenants/${tenantId}/members/`,
    ADJUST: (tenantId: string, accountId: string) => `/loyalty/console/tenants/${tenantId}/members/${accountId}/adjust/`,
  },

  // Vendor Management (P6.11) — food_court only
  VENDORS: {
    LIST: '/vendors/',
    DETAIL: (id: string) => `/vendors/${id}/`,
    STATS: (id: string) => `/vendors/${id}/stats/`,
    SETTLEMENTS: (id: string) => `/vendors/${id}/settlements/`,
    ADMIN_LIST: '/admin/vendors/',
    ADMIN_DETAIL: (id: string) => `/admin/vendors/${id}/`,
    ADMIN_SETTLEMENTS: '/admin/settlements/',
  },

  // Promotions (P6.10)
  PROMOTIONS: {
    LIST: '/promotions/',
    ACTIVE: '/promotions/active/',
    DETAIL: (id: string) => `/promotions/${id}/`,
    ACTIVATE: (id: string) => `/promotions/${id}/activate/`,
  },

  // Admin (P5.1) — backend-gated endpoints; mocked until API is deployed
  ADMIN: {
    STATS: '/admin/stats/',
    ORDERS: '/admin/orders/',
    RESERVATIONS: '/admin/reservations/',
    CUSTOMERS: '/admin/customers/',
    CUSTOMER_DETAIL: (id: string) => `/admin/customers/${id}/`,
    CUSTOMER_STATS: (id: string) => `/admin/customers/${id}/stats/`,
  },

  // Analytics (P6.13) — cross-module analytics dashboard
  ANALYTICS: {
    SUMMARY: '/admin/analytics/summary/',
    REVENUE: '/admin/analytics/revenue/',
    RESERVATIONS: '/admin/analytics/reservations/',
    LOYALTY: '/admin/analytics/loyalty/',
    PROMOTIONS: '/admin/analytics/promotions/',
    VENDORS: '/admin/analytics/vendors/',
    MENU: '/admin/analytics/menu/',
    BRANCH: (branchId: string) => `/admin/analytics/branches/${branchId}/`,
  },
  // RBAC — verified backend contract (paths relative to API base `/api`)
  RBAC: {
    PERMISSIONS: '/permissions/',
    TENANT_ROLES: (tenantId: string) => `/tenants/${tenantId}/roles/`,
    STAFF_MEMBERSHIPS: (tenantId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/`,
    /** The signed-in person's own pending staff invitations. */
    MY_INVITATIONS: '/authorization/my-invitations/',
    MY_INVITATION_ANSWER: (membershipId: string, answer: 'accept' | 'decline') =>
      `/authorization/my-invitations/${membershipId}/${answer}/`,
    /** POST {identifier}: one user by full email or phone (never in the URL). */
    STAFF_USER_LOOKUP: (tenantId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/lookup-user/`,
    STAFF_MEMBERSHIP: (tenantId: string, membershipId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/${membershipId}/`,
    STAFF_MEMBERSHIP_REMOVE: (tenantId: string, membershipId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/${membershipId}/remove/`,
    STAFF_MEMBERSHIP_RESEND: (tenantId: string, membershipId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/${membershipId}/resend/`,
    ASSIGNMENTS: (tenantId: string) =>
      `/authorization/tenants/${tenantId}/staff-assignments/`,
    ASSIGNMENT: (tenantId: string, assignmentId: string) =>
      `/authorization/tenants/${tenantId}/staff-assignments/${assignmentId}/`,
    PERMISSION_OVERRIDES: (tenantId: string) =>
      `/authorization/tenants/${tenantId}/permission-overrides/`,
    MEMBERSHIP_PERMISSION_OVERRIDES: (tenantId: string, membershipId: string) =>
      `/authorization/tenants/${tenantId}/memberships/${membershipId}/permission-overrides/`,
    MEMBERSHIP_PERMISSION_OVERRIDE: (
      tenantId: string,
      membershipId: string,
      overrideId: string,
    ) =>
      `/authorization/tenants/${tenantId}/memberships/${membershipId}/permission-overrides/${overrideId}/`,
    MEMBERSHIP_BRANCH_PERMISSIONS: (tenantId: string, membershipId: string) =>
      `/authorization/tenants/${tenantId}/memberships/${membershipId}/branch-permissions/`,
    PERMISSION_OVERRIDE: (tenantId: string, overrideId: string) =>
      `/authorization/tenants/${tenantId}/permission-overrides/${overrideId}/`,
    PERMISSION_AUDIT: (tenantId: string) =>
      `/authorization/tenants/${tenantId}/permission-audit/`,
    ROLE_PERMISSIONS: (roleId: string) => `/authorization/roles/${roleId}/permissions/`,
  },

  // Staff Management (P7.2) — aliases verified RBAC staff-membership paths
  STAFF: {
    LIST: (tenantId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/`,
    DETAIL: (tenantId: string, membershipId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/${membershipId}/`,
    INVITE: (tenantId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/`,
    UPDATE_ROLES: (tenantId: string, membershipId: string) =>
      `/authorization/tenants/${tenantId}/staff-assignments/`,
    ACTIVATE: (tenantId: string, membershipId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/${membershipId}/activate/`,
    SUSPEND: (tenantId: string, membershipId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/${membershipId}/suspend/`,
    REMOVE: (tenantId: string, membershipId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/${membershipId}/remove/`,
    INVITES: (tenantId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/`,
    CANCEL_INVITE: (tenantId: string, membershipId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/${membershipId}/remove/`,
    RESEND_INVITE: (tenantId: string, membershipId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/${membershipId}/resend/`,
    ACCEPT_INVITE: (tenantId: string, membershipId: string) =>
      `/authorization/tenants/${tenantId}/staff-memberships/${membershipId}/`,
    TRANSFER_OWNERSHIP: (tenantId: string) => `/tenants/${tenantId}/transfer-ownership/`,
  },
} as const
