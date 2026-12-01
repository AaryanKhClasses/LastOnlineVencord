import type { PresenceStatus, TrackedUser, UserLastSeen } from '../types'
import type { PresenceObservation } from './presence'

const activeStatuses: PresenceStatus[] = ['online', 'idle', 'dnd']

function cloneLastSeen(lastSeen: UserLastSeen): UserLastSeen {
    return { ...lastSeen }
}

function cloneTrackedUser(user: TrackedUser): TrackedUser {
    return {
        ...user,
        lastSeen: cloneLastSeen(user.lastSeen)
    }
}

export class PresenceTracker {
    private readonly trackedUsers = new Map<string, TrackedUser>()

    addUser(userId: string, addedAt = Date.now()): TrackedUser {
        const existing = this.trackedUsers.get(userId)
        if(existing) return cloneTrackedUser(existing)

        const user: TrackedUser = {
            userId,
            addedAt,
            lastSeen: {
                userId,
                lastOnlineAt: null,
                lastStatus: 'unknown',
                lastStatusChangeAt: null,
                firstTrackedAt: addedAt,
                lastUpdatedAt: addedAt
            }
        }

        this.trackedUsers.set(userId, user)
        return cloneTrackedUser(user)
    }

    initializeUser(userId: string, observation: PresenceObservation): TrackedUser {
        if(!this.isTracking(userId)) this.addUser(userId, observation.observedAt)

        this.observe({
            ...observation,
            userId
        })
        return this.getUser(userId)!
    }

    removeUser(userId: string): boolean {
        return this.trackedUsers.delete(userId)
    }

    observe(observation: PresenceObservation): UserLastSeen | null {
        const user = this.trackedUsers.get(observation.userId)
        if(!user) return null

        const lastSeen = user.lastSeen
        const isActive = activeStatuses.includes(observation.status)
        const statusChanged = lastSeen.lastStatus !== observation.status

        if(isActive) lastSeen.lastOnlineAt = observation.observedAt
        if(statusChanged) lastSeen.lastStatusChangeAt = observation.observedAt

        lastSeen.lastStatus = observation.status
        lastSeen.lastUpdatedAt = observation.observedAt

        return cloneLastSeen(lastSeen)
    }

    getUser(userId: string): TrackedUser | undefined {
        const user = this.trackedUsers.get(userId)
        return user ? cloneTrackedUser(user) : undefined
    }

    getLastSeen(userId: string): UserLastSeen | undefined {
        const lastSeen = this.trackedUsers.get(userId)?.lastSeen
        return lastSeen ? cloneLastSeen(lastSeen) : undefined
    }

    getAll(): TrackedUser[] {
        return Array.from(this.trackedUsers.values(), cloneTrackedUser)
    }

    isTracking(userId: string): boolean {
        return this.trackedUsers.has(userId)
    }

    restoreFromStore(store: { users: Record<string, TrackedUser> }): void {
        for(const [userId, tracked] of Object.entries(store.users ?? {})) {
            if(!this.isTracking(userId)) this.addUser(userId, tracked.addedAt)
            const user = this.trackedUsers.get(userId)
            if(user) user.lastSeen = cloneLastSeen(tracked.lastSeen)
        }
    }

    toStore(): { version: number, users: Record<string, TrackedUser> } {
        const users: Record<string, TrackedUser> = {}
        for(const [userId, user] of this.trackedUsers) {
            users[userId] = cloneTrackedUser(user)
        }
        return { version: 1, users }
    }

    clear(): void {
        this.trackedUsers.clear()
    }
}
