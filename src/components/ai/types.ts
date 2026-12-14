// AI Trip Curator ⇄ backend contract. Mirrors the API's
// src/services/ai/tools.js (action cards) and src/routes/ai.routes.js (chat
// envelope); kept in step with the web client's src/components/ai/types.ts.

export type CardType =
  | 'create_trip'
  | 'join_trip'
  | 'buddy_request'
  | 'save_trip'
  | 'invite_to_trip'
  | 'save_search_intent'
  | 'upgrade';

export interface ActionCard {
  id: string;
  type: CardType;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'GET';
  endpoint: string; // absolute API path, e.g. "/api/trips/create_trip"
  label: string;
  payload?: Record<string, unknown>;

  // trip / buddy context
  tripId?: string;
  tripTitle?: string;
  userId?: string;
  userName?: string;
  joiningPolicy?: 'open' | 'approval_required' | 'invite_only';

  // gates
  requiresKyc?: boolean;
  kycStatus?: string;
  kycMethod?: 'metamap' | 'custom_kyc';
  verifyEndpoint?: string;
  priorityRankingAvailable?: boolean;

  // upgrade — the exact quote /subscriptions/create will charge this user.
  // The app opens its Pro screen for this card rather than POSTing it.
  provider?: 'stripe' | 'flutterwave' | null;
  amount?: number;
  currency?: string;
  priceLabel?: string;
  features?: string[];
}

export interface TripResult {
  id: string;
  title: string;
  category?: string;
  startDate?: string;
  endDate?: string;
  budget?: { amount: number; currency?: string } | null;
  location?: string | null;
  organizer?: string | null;
  participants?: number;
}

export interface BuddyResult {
  id: string;
  name: string;
  compatibilityScore?: number;
  matchReasons?: string[];
}

export interface ToolResult {
  tool: string;
  trips?: TripResult[];
  buddies?: BuddyResult[];
}

export interface Paywall {
  feature: string;
  message: string;
  upgradeUrl?: string;
  amount?: number;
  currency?: string;
  priceLabel?: string;
}

export interface ChatResponse {
  conversationId: string;
  reply: string;
  actionCards: ActionCard[];
  results: ToolResult[];
  paywall: Paywall | null;
  suggestions?: string[];
}

// GET /api/ai/opener — a proactive greeting + starter quick-replies (no LLM).
export interface Opener {
  greeting: string;
  suggestions: string[];
}

export interface SavedIntent {
  _id: string;
  label: string;
  filters: {
    query?: string;
    category?: string;
    location?: string;
    minBudget?: number;
    maxBudget?: number;
    startDate?: string;
    endDate?: string;
  };
  active: boolean;
  matchCount: number;
  lastNotifiedAt: string | null;
  createdAt: string;
}
