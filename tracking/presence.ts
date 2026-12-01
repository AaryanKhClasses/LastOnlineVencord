import type { PresenceStatus } from '../types'

export interface DiscordPresenceUpdate {
    user?: {
        id?: string
        username?: string
    }
    status?: string
    clientStatus?: {
        desktop?: string
        web?: string
        mobile?: string
        console?: string
    }
}

export interface PresenceUpdateEvent {
    updates: DiscordPresenceUpdate[]
}

export interface PresenceObservation {
    userId: string
    status: PresenceStatus
    clientStatus?: DiscordPresenceUpdate['clientStatus']
    observedAt: number
}

export function normalizePresenceStatus(status?: string): PresenceStatus {
    switch(status) {
        case 'online':
        case 'idle':
        case 'dnd':
        case 'offline':
            return status

        default:
            return 'unknown'
    }
}

export function arePresenceObservationsEqual(
    previous: PresenceObservation,
    next: PresenceObservation
): boolean {
    return previous.status === next.status
}

export class PresenceObserver {
    private readonly observations = new Map<string, PresenceObservation>()

    seed(userId: string, status?: string): void {
        this.observations.set(userId, {
            userId,
            status: normalizePresenceStatus(status),
            observedAt: Date.now()
        })
    }

    observe(update: DiscordPresenceUpdate): PresenceObservation | null {
        const userId = update.user?.id
        if(!userId) return null

        const observation: PresenceObservation = {
            userId,
            status: normalizePresenceStatus(update.status),
            clientStatus: update.clientStatus,
            observedAt: Date.now()
        }

        const previous = this.observations.get(userId)
        if(previous && arePresenceObservationsEqual(previous, observation)) return null

        this.observations.set(userId, observation)
        return observation
    }

    get(userId: string): PresenceObservation | undefined {
        return this.observations.get(userId)
    }

    clear(): void {
        this.observations.clear()
    }
}
