import * as DataStore from '@api/DataStore'
import { definePluginSettings } from '@api/Settings'
import definePlugin, { OptionType } from '@utils/types'
import { findStoreLazy } from '@webpack'
import { ChannelStore, PresenceStore, React, useEffect, useState } from '@webpack/common'
import './styles.css'
import { normalizePresenceStatus, PresenceObserver, type PresenceUpdateEvent } from './tracking/presence'
import { PresenceTracker } from './tracking/tracker'
import type { LastOnlineStore, PresenceStatus } from './types'
import { formatRelativeTime } from './utils/time'

const presenceObserver = new PresenceObserver()
const presenceTracker = new PresenceTracker()

type PrivateChannelSortStoreLike = { getPrivateChannelIds?: () => string[] }
const PrivateChannelSortStore = findStoreLazy('PrivateChannelSortStore') as PrivateChannelSortStoreLike

const activeStatuses: PresenceStatus[] = ['online', 'idle', 'dnd']
const activeTracked = new Set<string>()

const settings = definePluginSettings({
    trackingMode: {
        type: OptionType.SELECT,
        description: 'Which users should be tracked',
        options: [
            { label: 'Selected users only', value: 'selected' },
            { label: 'Top DMs', value: 'topDms', default: true },
            { label: 'All DMs', value: 'allDms' }
        ]
    },
    trackedUserIds: {
        type: OptionType.STRING,
        description: 'Comma or newline separated user IDs to track (used when mode is Selected)',
        default: ''
    },
    topDmCount: {
        type: OptionType.NUMBER,
        description: 'How many users from the top of the DM list to track',
        default: 10,
        min: 1,
        max: 50
    },
    showLastOnline: {
        type: OptionType.BOOLEAN,
        description: 'Show the last online text in the DM list',
        default: true
    },
    onlyWhenOffline: {
        type: OptionType.BOOLEAN,
        description: 'Only show the text while the user is offline',
        default: true
    }
})

let refreshTimer: ReturnType<typeof setInterval> | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null
let started = false

function getDmUserIds(limit = Number.POSITIVE_INFINITY): string[] {
    const channelIds = PrivateChannelSortStore.getPrivateChannelIds?.() ?? []
    const result: string[] = []
    const seen = new Set<string>()

    for(const channelId of channelIds) {
        if(result.length >= limit) break
        const channel = ChannelStore.getChannel(channelId)
        if(!channel || (channel.type !== 1 && channel.isDM?.() !== true)) continue

        const userId = typeof channel.getRecipientId === 'function'
            ? channel.getRecipientId()
            : channel.recipients?.[0]

        if(!userId || seen.has(userId)) continue
        seen.add(userId)
        result.push(userId)
    }

    return result
}

function parseUserIds(value: string): string[] {
    return value
        .split(/[\s,]+/)
        .map((id: string) => id.trim())
        .filter(id => /^\d+$/.test(id))
}

function computeTrackedUserIds(): string[] {
    const mode = settings.store.trackingMode

    if(mode === 'selected') return parseUserIds(settings.store.trackedUserIds)
    if(mode === 'allDms') return getDmUserIds()

    const count = Number.isFinite(settings.store.topDmCount) ? Math.max(1, Math.floor(settings.store.topDmCount)) : 10
    return getDmUserIds(count)
}

function seedTrackedUser(userId: string) {
    if(!presenceTracker.isTracking(userId)) presenceTracker.addUser(userId)

    const status = normalizePresenceStatus(PresenceStore.getStatus(userId))
    presenceObserver.seed(userId, status)

    if(activeStatuses.includes(status)) {
        presenceTracker.initializeUser(userId, {
            userId,
            status,
            observedAt: Date.now()
        })
    }
}

function refreshTrackedUsers() {
    const desired = new Set(computeTrackedUserIds())

    for(const userId of desired) {
        if(!activeTracked.has(userId)) seedTrackedUser(userId)
        activeTracked.add(userId)
    }

    for(const userId of Array.from(activeTracked)) {
        if(desired.has(userId)) continue
        activeTracked.delete(userId)
    }
}

function scheduleSave() {
    if(saveTimer) return
    saveTimer = setTimeout(() => {
        saveTimer = null
        void DataStore.set('LastOnline_v1', presenceTracker.toStore()).catch(() => { })
    }, 5000)
}

async function flushSave() {
    if(saveTimer) {
        clearTimeout(saveTimer)
        saveTimer = null
    }

    try {
        await DataStore.set('LastOnline_v1', presenceTracker.toStore())
    } catch {
        // ignore
    }
}

function LastOnlineText({ userId }: { userId: string }) {
    const [, setTick] = useState(0)

    useEffect(() => {
        const timer = setInterval(() => setTick((t: number) => t + 1), 30000)
        return () => clearInterval(timer)
    }, [])

    const lastSeen = presenceTracker.getLastSeen(userId)
    if(!lastSeen?.lastOnlineAt) return null

    return React.createElement(
        'div',
        { className: 'vc-lastonline' },
        'Last Online ',
        formatRelativeTime(lastSeen.lastOnlineAt)
    )
}

export default definePlugin({
    name: 'LastOnline',
    description: 'Track when Discord users were last observed online.',
    authors: [
        {
            name: 'aaryankh',
            id: 639352891018051584n
        }
    ],
    settings,

    patches: [
        {
            find: 'PrivateChannel.renderAvatar',
            replacement: {
                match: /(subText:)(.+?)(?=,name:)/,
                replace: '$1$self.shouldShowLastOnline(t.recipients?.length === 1 ? { id: t.recipients[0] } : null)?$self.buildLastOnline({ id: t.recipients[0] }):$2'
            }
        }
    ],

    flux: {
        PRESENCE_UPDATES({ updates }: PresenceUpdateEvent) {
            if(!updates?.length) return

            for(const update of updates) {
                const observation = presenceObserver.observe(update)
                if(!observation) continue
                if(!activeTracked.has(observation.userId)) continue

                if(!presenceTracker.isTracking(observation.userId)) {
                    presenceTracker.addUser(observation.userId, observation.observedAt)
                }

                const lastSeen = presenceTracker.observe(observation)
                if(!lastSeen) continue

                scheduleSave()
                if(observation.status === 'offline') void flushSave()
            }
        }
    },

    async start() {
        started = true
        presenceObserver.clear()
        presenceTracker.clear()
        activeTracked.clear()

        const stored = await DataStore.get<LastOnlineStore>('LastOnline_v1')
        if(stored?.users) presenceTracker.restoreFromStore(stored)

        refreshTrackedUsers()

        for(const userId of PresenceStore.getUserIds()) {
            if(!activeTracked.has(userId)) continue
            seedTrackedUser(userId)
        }

        refreshTimer = setInterval(refreshTrackedUsers, 60000)
    },

    async stop() {
        started = false
        if(refreshTimer) {
            clearInterval(refreshTimer)
            refreshTimer = null
        }

        presenceObserver.clear()
        await flushSave()
        presenceTracker.clear()
        activeTracked.clear()
    },

    getLastSeen(userId: string) {
        return presenceTracker.getLastSeen(userId)
    },

    isTracking(userId: string) {
        return activeTracked.has(userId)
    },

    shouldShowLastOnline(user: { id?: string } | null | undefined) {
        if(!started) return false
        if(!settings.store.showLastOnline) return false
        if(!user?.id) return false
        if(!activeTracked.has(user.id)) return false

        const lastSeen = presenceTracker.getLastSeen(user.id)
        if(!lastSeen?.lastOnlineAt) return false

        if(settings.store.onlyWhenOffline) {
            const status = normalizePresenceStatus(PresenceStore.getStatus(user.id))
            if(status !== 'offline') return false
        }

        return true
    },

    buildLastOnline(user: { id?: string } | null | undefined) {
        if(!user?.id) return null
        return React.createElement(LastOnlineText, { userId: user.id })
    }
})
