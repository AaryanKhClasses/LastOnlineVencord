export type DiscordUserId = string

export type PresenceStatus = "online" | "idle" | "dnd" | "offline" | "unknown"

export interface UserPresenceSnapshot {
    userId: DiscordUserId
    status: PresenceStatus
    observedAt: number
}

export interface UserLastSeen {
    userId: DiscordUserId
    lastOnlineAt: number | null
    lastStatus: PresenceStatus
    lastStatusChangeAt: number | null
    firstTrackedAt: number
    lastUpdatedAt: number
}

export interface TrackedUser {
    userId: DiscordUserId
    addedAt: number
    lastSeen: UserLastSeen
}

export interface LastOnlineStore {
    version: number
    users: Record<DiscordUserId, TrackedUser>
}
