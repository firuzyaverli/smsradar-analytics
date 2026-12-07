/**
 * Service contract the UI depends on (spec §2). The UI never reads mock JSON directly.
 * A future REST adapter implements the same interface; proposed endpoints
 * (GET /api/analytics/daily-metrics, …) are NOT confirmed APIs.
 */

export const USER_SORT_KEYS = ['registeredAt', 'userId', 'lotteryChances']

export const VEHICLE_SORT_KEYS = ['addedAt', 'vehicleId', 'userId', 'status', 'platform']

export const SUBSCRIPTION_STATUS_SORT_KEYS = ['subscriptionId', 'userId', 'service', 'status']

export const SUBSCRIPTION_USER_SORT_KEYS = ['userId']

export const VEHICLE_SUBSCRIPTION_SORT_KEYS = ['userId']

export const EVENT_SORT_KEYS = ['occurredAt', 'subscriptionId', 'userId', 'service', 'status']

export const CHARGE_SORT_KEYS = ['chargedAt', 'transactionId', 'subscriptionId', 'userId', 'service', 'status']
