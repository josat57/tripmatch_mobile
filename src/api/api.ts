import axios from 'axios';
import * as SecureStore from 'expo-secure-store';

import type { ActionCard, ChatResponse, Opener, SavedIntent } from '../components/ai/types';

const DEFAULT_HOST = 'https://api.tripmatch.online';
const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? `${DEFAULT_HOST}/api`;
// Exported for screens that load server pages directly (e.g. hosted checkout).
export const API_BASE_URL = BASE_URL;

const tokenStore = {
  getAccessToken: () => SecureStore.getItemAsync('accessToken'),
  getRefreshToken: () => SecureStore.getItemAsync('refreshToken'),
  setAccessToken: (t: string) => SecureStore.setItemAsync('accessToken', t),
  setRefreshToken: (t: string) => SecureStore.setItemAsync('refreshToken', t),
  clear: () =>
    Promise.all([
      SecureStore.deleteItemAsync('accessToken'),
      SecureStore.deleteItemAsync('refreshToken'),
    ]),
  hasToken: () => SecureStore.getItemAsync('accessToken').then(Boolean),
};

const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  withCredentials: false,
  timeout: 15000,
});

// Unwrap the backend's `{ status, data: { ... } }` envelope
const unwrap = (res: { data: { data?: unknown } }) =>
  (res.data as { data?: unknown }).data ?? res.data;

api.interceptors.request.use(async (config) => {
  const token = await tokenStore.getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Shared promise so two simultaneous 401s don't both attempt refresh
let refreshPromise: Promise<string | null> | null = null;

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;

      if (!refreshPromise) {
        refreshPromise = (async () => {
          try {
            const refreshToken = await tokenStore.getRefreshToken();
            if (!refreshToken) return null;
            const res = await api.post('/auth/refresh', { refreshToken });
            const newToken =
              (res.data as { data?: { accessToken?: string } }).data?.accessToken ??
              (res.data as { accessToken?: string }).accessToken;
            if (!newToken) return null;
            await tokenStore.setAccessToken(newToken);
            return newToken;
          } catch {
            await tokenStore.clear();
            return null;
          } finally {
            refreshPromise = null;
          }
        })();
      }

      const newToken = await refreshPromise;
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      }
    }
    return Promise.reject(error);
  }
);

// ── Auth ──────────────────────────────────────────────────────────────────────
export const Auth = {
  forgotPassword: async (email: string) => {
    const res = await api.post('/auth/forgot_password', { email });
    return unwrap(res);
  },
  verifyOTP: async (email: string, otp: string) => {
    const res = await api.post('/auth/verify_otp', { email, otp });
    return unwrap(res);
  },
  resetPassword: async (resetToken: string, password: string) => {
    const res = await api.post('/auth/reset_password', { resetToken, password });
    return unwrap(res);
  },
  changePassword: async (currentPassword: string, newPassword: string) => {
    const res = await api.post('/auth/change_password', { currentPassword, newPassword });
    return unwrap(res);
  },
  register: async (data: {
    email: string;
    password: string;
    termsAccepted: boolean;
    firstName?: string;
    lastName?: string;
    travelPreferences?: Record<string, unknown>;
  }) => {
    const res = await api.post('/auth/signup', data);
    const payload = unwrap(res) as { accessToken?: string; refreshToken?: string; user?: unknown };
    if (payload.accessToken) {
      await tokenStore.setAccessToken(payload.accessToken);
      if (payload.refreshToken) await tokenStore.setRefreshToken(payload.refreshToken);
    }
    return payload;
  },
  signIn: async (email: string, password: string) => {
    const res = await api.post('/auth/signin', { email, password });
    const payload = unwrap(res) as { accessToken?: string; refreshToken?: string; user?: unknown };
    if (payload.accessToken) {
      await tokenStore.setAccessToken(payload.accessToken);
      if (payload.refreshToken) await tokenStore.setRefreshToken(payload.refreshToken);
    }
    return payload;
  },
  signOut: async () => {
    try { await api.post('/auth/signout'); } catch {}
    await tokenStore.clear();
  },
  getMe: async () => {
    const res = await api.get('/auth/get_profile_details');
    return unwrap(res);
  },
  resendVerification: async () => {
    const res = await api.post('/auth/resend-verification-email');
    return unwrap(res);
  },
  registerDeviceToken: async (token: string) => {
    const res = await api.post('/users/device-token', { token });
    return unwrap(res);
  },
  hasToken: tokenStore.hasToken,
};

// ── Buddy / Matches ───────────────────────────────────────────────────────────
export const Buddy = {
  getSuggestions: async (limit = 20) => {
    const res = await api.get(`/buddies/suggestions?limit=${limit}`);
    return unwrap(res);
  },
  sendRequest: async (userId: string, message?: string) => {
    const res = await api.post(`/buddies/request/${userId}`, { message });
    return unwrap(res);
  },
  getBuddies: async () => {
    const res = await api.get('/buddies');
    return unwrap(res);
  },
  getRequests: async () => {
    const res = await api.get('/buddies/requests');
    return unwrap(res);
  },
  respondToRequest: async (requestId: string, status: 'accepted' | 'declined') => {
    const res = await api.post(`/buddies/respond/${requestId}`, { status });
    return unwrap(res);
  },
};

// ── Messaging ─────────────────────────────────────────────────────────────────
export const Messaging = {
  getConversations: async () => {
    const res = await api.get('/messaging/conversations');
    return unwrap(res);
  },
  getDirectHistory: async (userId: string, limit = 50) => {
    const res = await api.get(`/messaging/history/direct/${userId}`, { params: { limit } });
    return unwrap(res);
  },
  sendDirectMessage: async (userId: string, content: string) => {
    const res = await api.post(`/messaging/direct/${userId}`, { content });
    return unwrap(res);
  },
  getWsToken: async () => {
    const res = await api.get('/messaging/ws-token');
    return unwrap(res) as { token: string };
  },
  uploadImage: async (uri: string) => {
    const filename = uri.split('/').pop() ?? 'photo.jpg';
    const ext = /\.(\w+)$/.exec(filename)?.[1] ?? 'jpeg';
    const formData = new FormData();
    formData.append('image', { uri, name: filename, type: `image/${ext}` } as unknown as Blob);
    const res = await api.post('/uploads/upload_profile_image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return unwrap(res) as { imageUrl: string };
  },
};

// ── Trips ─────────────────────────────────────────────────────────────────────
// GET /trips/currency-defaults — the create form's currency defaults.
export interface TripCurrencyDefaults {
  userCountry: string | null; // ISO code
  defaultCurrency: string; // the creator's local currency (or USD)
  currencies: string[]; // every currency a trip may use
  countries: { code: string; name: string; currency: string }[];
}

export const Trips = {
  // Defaults: trip country's currency, else the creator's country's, else USD.
  getCurrencyDefaults: async () => {
    const res = await api.get('/trips/currency-defaults');
    return unwrap(res) as TripCurrencyDefaults;
  },
  list: async (page = 1, limit = 20, filters?: Record<string, unknown>) => {
    const res = await api.get('/trips/all_trips', { params: { page, limit, ...filters } });
    return unwrap(res);
  },
  listMine: async () => {
    const res = await api.get('/trips/my_trips');
    return unwrap(res);
  },
  getById: async (id: string) => {
    const res = await api.get(`/trips/${id}`);
    return unwrap(res);
  },
  create: async (data: Record<string, unknown>) => {
    const res = await api.post('/trips/create_trip', data);
    return unwrap(res);
  },
  requestToJoin: async (tripId: string, message?: string) => {
    const res = await api.post(`/trips/join_trip/${tripId}`, { message });
    return unwrap(res);
  },
  joinWaitlist: async (tripId: string) => {
    const res = await api.post(`/trips/${tripId}/waitlist`);
    return unwrap(res);
  },
  search: async (query: string, filters?: Record<string, unknown>) => {
    const res = await api.get('/search/trips', { params: { q: query, ...filters } });
    return unwrap(res);
  },
  searchNearby: async (latitude: number, longitude: number, radius = 50) => {
    const res = await api.get('/search/nearby', { params: { latitude, longitude, radius } });
    return unwrap(res);
  },
  getJoinRequests: async (tripId: string) => {
    const res = await api.get(`/trips/${tripId}/requests`);
    return unwrap(res);
  },
  approveRequest: async (tripId: string, requestId: string) => {
    const res = await api.post(`/trips/${tripId}/requests/${requestId}/approve`);
    return unwrap(res);
  },
  rejectRequest: async (tripId: string, requestId: string) => {
    const res = await api.post(`/trips/${tripId}/requests/${requestId}/reject`);
    return unwrap(res);
  },
  addReview: async (tripId: string, rating: number, comment: string) => {
    const res = await api.post(`/trips/${tripId}/reviews`, { rating, comment });
    return unwrap(res);
  },
  addPhotos: async (tripId: string, uri: string) => {
    const filename = uri.split('/').pop() ?? 'photo.jpg';
    const ext = /\.(\w+)$/.exec(filename)?.[1] ?? 'jpeg';
    const formData = new FormData();
    formData.append('photos', { uri, name: filename, type: `image/${ext}` } as unknown as Blob);
    const res = await api.post(`/uploads/add_trip_photos/${tripId}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return unwrap(res);
  },
};

// ── Notifications ─────────────────────────────────────────────────────────────
export const Notifications = {
  getUnreadCount: async () => {
    const res = await api.get('/notifications/get_notification_count');
    return unwrap(res) as { count: number };
  },
  list: async () => {
    const res = await api.get('/notifications');
    return unwrap(res);
  },
  markAllRead: async () => {
    const res = await api.post('/notifications/mark_all_read');
    return unwrap(res);
  },
  markRead: async (id: string) => {
    const res = await api.post('/notifications/mark_read', { id });
    return unwrap(res);
  },
};

// ── User Profile ──────────────────────────────────────────────────────────────
export const UserProfile = {
  getMe: async () => {
    const res = await api.get('/users/get_profile');
    return unwrap(res);
  },
  update: async (data: Record<string, unknown>) => {
    const res = await api.put('/auth/updateprofile', data);
    return unwrap(res);
  },
  uploadPhoto: async (uri: string) => {
    const filename = uri.split('/').pop() ?? 'photo.jpg';
    const ext = /\.(\w+)$/.exec(filename)?.[1] ?? 'jpeg';
    const formData = new FormData();
    formData.append('image', { uri, name: filename, type: `image/${ext}` } as unknown as Blob);
    const res = await api.post('/uploads/upload_profile_image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return unwrap(res);
  },
};

// ── Users ─────────────────────────────────────────────────────────────────────
export const Users = {
  block: async (userId: string) => {
    const res = await api.post(`/users/block/${userId}`);
    return unwrap(res);
  },
  unblock: async (userId: string) => {
    const res = await api.post(`/users/unblock/${userId}`);
    return unwrap(res);
  },
  report: async (userId: string, reason: string, details?: string) => {
    const res = await api.post(`/users/report/${userId}`, { reason, details });
    return unwrap(res);
  },
  getById: async (userId: string) => {
    const res = await api.get(`/users/${userId}`);
    return unwrap(res);
  },
  getTravelDNA: async (userId: string) => {
    const res = await api.get(`/users/${userId}/travel-dna`);
    return unwrap(res);
  },
  getAchievements: async (userId: string) => {
    const res = await api.get(`/users/${userId}/achievements`);
    return unwrap(res);
  },
  getAchievementDefinitions: async () => {
    const res = await api.get('/users/achievements/definitions');
    return unwrap(res);
  },
  checkAchievements: async () => {
    const res = await api.post('/users/me/achievements/check');
    return unwrap(res);
  },
  getStats: async () => {
    const res = await api.get('/users/me/stats');
    return unwrap(res);
  },
  getBucketList: async () => {
    const res = await api.get('/users/me/bucket-list');
    return unwrap(res);
  },
  addToBucketList: async (destination: string, country?: string) => {
    const res = await api.post('/users/me/bucket-list', { destination, country });
    return unwrap(res);
  },
  removeFromBucketList: async (destination: string) => {
    const res = await api.delete(`/users/me/bucket-list/${encodeURIComponent(destination)}`);
    return unwrap(res);
  },
  updateNotificationPreferences: async (prefs: Record<string, boolean>) => {
    const res = await api.put('/users/notification_preferences', prefs);
    return unwrap(res);
  },
  updatePrivacySettings: async (settings: Record<string, unknown>) => {
    const res = await api.put('/users/privacy_settings', settings);
    return unwrap(res);
  },
  deleteAccount: async () => {
    const res = await api.delete('/users/delete_account');
    return unwrap(res);
  },
};

// ── KYC ───────────────────────────────────────────────────────────────────────
export const KYC = {
  getStatus: async () => {
    const res = await api.get('/kyc/status');
    return unwrap(res);
  },
  upload: async (data: {
    type: 'passport' | 'national_id' | 'driver_license';
    number: string;
    frontImage: string;
    backImage?: string;
    selfieImage: string;
    expiresAt: string;
    country: string;
    issuedAt?: string;
    placeOfBirth?: string;
    placeOfIssue?: string;
  }) => {
    const res = await api.post('/kyc/upload', data);
    return unwrap(res);
  },
  resubmit: async (data: Record<string, unknown>) => {
    const res = await api.post('/kyc/resubmit', data);
    return unwrap(res);
  },
};

// ── Trip Expenses ─────────────────────────────────────────────────────────────
export const Expenses = {
  list: async (tripId: string) => {
    const res = await api.get(`/trips/${tripId}/expenses`);
    return unwrap(res);
  },
  add: async (tripId: string, data: {
    description: string;
    amount: number;
    category: 'food' | 'transport' | 'accommodation' | 'activities' | 'other';
    splitBetween: { user: string; share: number }[];
    date?: string;
  }) => {
    const res = await api.post(`/trips/${tripId}/expenses`, data);
    return unwrap(res);
  },
  settle: async (tripId: string, expenseId: string) => {
    const res = await api.post(`/trips/${tripId}/expenses/${expenseId}/settle`);
    return unwrap(res);
  },
  delete: async (tripId: string, expenseId: string) => {
    const res = await api.delete(`/trips/${tripId}/expenses/${expenseId}`);
    return unwrap(res);
  },
};

// ── Calendar ──────────────────────────────────────────────────────────────────
export const Calendar = {
  getEvents: async () => {
    const res = await api.get('/calendar/events');
    return unwrap(res);
  },
};

// ── Feed (Activity) ───────────────────────────────────────────────────────────
export const Feed = {
  getActivity: async (limit = 20, offset = 0) => {
    const res = await api.get('/feed', { params: { limit, offset } });
    return unwrap(res);
  },
  likeTrip: async (tripId: string) => {
    const res = await api.post(`/feed/like-trip/${tripId}`);
    return unwrap(res);
  },
  unlikeTrip: async (tripId: string) => {
    const res = await api.post(`/feed/unlike-trip/${tripId}`);
    return unwrap(res);
  },
  getLikedTrips: async () => {
    const res = await api.get('/feed/liked-trips');
    return unwrap(res);
  },
};

// ── AI Trip Curator ───────────────────────────────────────────────────────────
// Agentic curator: the server owns the thread (pass back the conversationId it
// returns) and replies with action cards the user confirms. Contract types live
// in src/components/ai/types.ts (mirrors the web client).
export const AI = {
  // One curator turn. LLM + tool calls can take a while, so allow longer than
  // the default 15s client timeout.
  chat: async (message: string, conversationId?: string) => {
    const res = await api.post('/ai/chat', { message, conversationId }, { timeout: 60000 });
    return unwrap(res) as ChatResponse;
  },
  // Personalised greeting + starter prompts (no LLM — instant).
  getOpener: async () => {
    const res = await api.get('/ai/opener');
    return unwrap(res) as Opener;
  },
  getConversations: async () => {
    const res = await api.get('/ai/conversations');
    return unwrap(res) as { _id: string; title?: string; lastMessageAt?: string }[];
  },
  getConversation: async (id: string) => {
    const res = await api.get(`/ai/conversations/${id}`);
    return unwrap(res);
  },
  // Confirm an action card by calling the real REST endpoint it points at. Card
  // endpoints are absolute ("/api/..."); our client already targets /api.
  executeCard: async (card: Pick<ActionCard, 'method' | 'endpoint' | 'payload'>) => {
    const res = await api.request({
      method: (card.method || 'POST').toLowerCase(),
      url: card.endpoint.replace(/^\/api(?=\/)/, ''),
      data: card.payload ?? {},
    });
    return unwrap(res);
  },
  // Trip alerts ("notify me when a matching trip is posted").
  listIntents: async () => {
    const res = await api.get('/ai/intents');
    return (unwrap(res) ?? []) as SavedIntent[];
  },
  deleteIntent: async (id: string) => {
    await api.delete(`/ai/intents/${id}`);
  },
  // One-shot trip template (no tools).
  generateTrip: async (preferences: { destination?: string; duration?: string; budget?: string; style?: string[] }) => {
    const res = await api.post('/ai/generate-trip', preferences, { timeout: 60000 });
    return unwrap(res);
  },
};

// ── Pro subscription ──────────────────────────────────────────────────────────
export interface ProPriceQuote {
  provider: 'stripe' | 'flutterwave';
  currency: string;
  amount: number; // major units
  periodDays: number;
  label: string; // "₦15,000"
  priceLabel: string; // "₦15,000/mo"
}

// /subscriptions/create returns a Stripe hosted Checkout URL or Flutterwave
// inline params (with a paymentPlan in recurring mode).
export type SubscriptionCheckout =
  | { provider: 'stripe'; checkoutUrl: string }
  | {
      provider: 'flutterwave';
      mode: 'one_off' | 'recurring';
      publicKey: string;
      txRef: string;
      amount: number;
      currency: string;
      customer: { email: string; name: string };
      meta: Record<string, string>;
      paymentPlan?: string | number;
    };

export interface SubscriptionStatus {
  plan: string;
  subscriptionStatus: string;
  isPro: boolean;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

export const Subscriptions = {
  getStatus: async () => {
    const res = await api.get('/subscriptions/status');
    return unwrap(res) as SubscriptionStatus;
  },
  getPrice: async () => {
    const res = await api.get('/subscriptions/price');
    return unwrap(res) as ProPriceQuote;
  },
  create: async () => {
    const res = await api.post('/subscriptions/create');
    return unwrap(res) as SubscriptionCheckout;
  },
  // Flutterwave: confirm the payment (the webhook is authoritative either way).
  flwVerify: async (transactionId: string) => {
    const res = await api.post('/subscriptions/flw/verify', { transactionId });
    return unwrap(res);
  },
  cancel: async () => {
    const res = await api.post('/subscriptions/cancel');
    return unwrap(res) as { currentPeriodEnd?: string | null };
  },
};

// ── Trip Comments ─────────────────────────────────────────────────────────────
export const TripComments = {
  list: async (tripId: string) => {
    const res = await api.get(`/trips/${tripId}/comments`);
    return unwrap(res);
  },
  add: async (tripId: string, content: string) => {
    const res = await api.post(`/trips/${tripId}/comments`, { content });
    return unwrap(res);
  },
  delete: async (tripId: string, commentId: string) => {
    const res = await api.delete(`/trips/${tripId}/comments/${commentId}`);
    return unwrap(res);
  },
};

// ── Payments / Badge ────────────────────────────────────────────────────────
export const Payments = {
  getConfig: async () => {
    const res = await api.get('/payments/config');
    return unwrap(res) as { publishableKey?: string };
  },
  createIntent: async (amount: number, purpose: string, metadata?: Record<string, string>) => {
    const res = await api.post('/payments/create-intent', { amount, purpose, metadata });
    return unwrap(res);
  },
  initiateBadgeCheckout: async () => {
    const res = await api.post('/payments/badge/initiate');
    return unwrap(res) as {
      provider: 'stripe' | 'flutterwave';
      amount: number;
      currency?: string;
      clientSecret?: string;
      paymentIntentId?: string;
      publicKey?: string;
      txRef?: string;
      customer?: { email: string; name: string };
      meta?: Record<string, string>;
    };
  },
  verifyBadge: async (transactionId: string) => {
    const res = await api.post('/payments/badge/verify', { transactionId });
    return unwrap(res);
  },
  getBadgeStatus: async () => {
    const res = await api.get('/payments/badge-status');
    return unwrap(res) as { active: boolean; tier: string; activatedAt: string | null };
  },
};

// ── Security (2FA) ──────────────────────────────────────────────────────
export const Security = {
  get2FAStatus: async () => {
    const res = await api.get('/auth/2fa/status');
    return unwrap(res) as { enabled: boolean; method?: string };
  },
  enable2FA: async (method: 'authenticator' | 'sms') => {
    const res = await api.post('/auth/2fa/enable', { method });
    return unwrap(res) as { secret?: string; qrCode?: string };
  },
  verify2FA: async (code: string) => {
    const res = await api.post('/auth/2fa/verify', { code });
    return unwrap(res);
  },
  disable2FA: async (password: string) => {
    const res = await api.post('/auth/2fa/disable', { password });
    return unwrap(res);
  },
};

// ── Notifications (Push) ────────────────────────────────────────────────
export const PushNotifications = {
  updatePreferences: async (prefs: Record<string, boolean>) => {
    const res = await api.put('/users/notification-preferences', prefs);
    return unwrap(res);
  },
  getPreferences: async () => {
    const res = await api.get('/users/notification-preferences');
    return unwrap(res) as Record<string, boolean>;
  },
};

// ── Live location sharing ───────────────────────────────────────────────
export interface LocationShareViewer {
  _id: string;
  firstName?: string;
  lastName?: string;
  profileImage?: string;
}

export interface LocationSharePosition {
  lng: number;
  lat: number;
  accuracy: number | null;
  at: number;
}

export interface LocationShare {
  _id: string;
  user: string | LocationShareViewer;
  trip: string | { _id: string; title?: string };
  viewers: LocationShareViewer[];
  precision: 'exact' | 'approx';
  status: 'active' | 'paused' | 'ended';
  expiresAt: string;
  lastSeenAt?: string;
  position?: LocationSharePosition | null;
}

/**
 * Positions travel over the socket (src/lib/socket.ts); these endpoints manage
 * the share itself — who may see it, and for how long.
 */
export const LocationShares = {
  /** Shares you are currently broadcasting. */
  mine: async () => {
    const res = await api.get('/location-shares/mine');
    return (unwrap(res) as { shares: LocationShare[] }).shares;
  },

  /** Shares other people have chosen to show you. */
  incoming: async () => {
    const res = await api.get('/location-shares/incoming');
    return (unwrap(res) as { shares: LocationShare[] }).shares;
  },

  /**
   * Start sharing. `viewerIds` is an explicit allowlist — the server rejects
   * anyone who is not on the trip, and refuses blocked users.
   */
  start: async (params: {
    tripId: string;
    viewerIds: string[];
    durationMinutes: number;
    precision?: 'exact' | 'approx';
  }) => {
    const res = await api.post('/location-shares', params);
    return (unwrap(res) as { share: LocationShare }).share;
  },

  /** Stop sharing. Also ejects viewers' live sockets server-side. */
  stop: async (shareId: string) => {
    const res = await api.delete(`/location-shares/${shareId}`);
    return (unwrap(res) as { share: LocationShare }).share;
  },

  /** Remove one person without ending the share. */
  removeViewer: async (shareId: string, viewerId: string) => {
    const res = await api.delete(`/location-shares/${shareId}/viewers/${viewerId}`);
    return (unwrap(res) as { share: LocationShare }).share;
  },

  /** One-off read; null when the sharer's device has gone quiet. */
  position: async (shareId: string) => {
    const res = await api.get(`/location-shares/${shareId}/position`);
    return (unwrap(res) as { position: LocationSharePosition | null }).position;
  },

  /**
   * Mint a public link for someone without an account (WhatsApp, SMS…).
   *
   * The token comes back exactly once and is never retrievable again — the
   * server stores only its hash. Defaults to coarse precision because these
   * links get forwarded.
   */
  createLink: async (
    shareId: string,
    params: { durationMinutes?: number; precision?: 'exact' | 'approx'; label?: string } = {},
  ) => {
    const res = await api.post(`/location-shares/${shareId}/links`, params);
    return unwrap(res) as {
      token: string;
      link: { _id: string; precision: string; label?: string; expiresAt: string };
    };
  },

  /** Links created for a share, with view counts so forwarding is visible. */
  listLinks: async (shareId: string) => {
    const res = await api.get(`/location-shares/${shareId}/links`);
    return (unwrap(res) as { links: LocationShareLinkSummary[] }).links;
  },

  /** Revoke a link — the only recall a sent message has. */
  revokeLink: async (linkId: string) => {
    const res = await api.delete(`/location-shares/links/${linkId}`);
    return unwrap(res);
  },
};

export interface LocationShareLinkSummary {
  _id: string;
  precision: 'exact' | 'approx';
  label?: string;
  expiresAt: string;
  viewCount: number;
  createdAt: string;
}

export default api;
