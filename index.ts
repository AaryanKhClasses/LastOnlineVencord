import * as DataStore from '@api/DataStore'
import { definePluginSettings } from '@api/Settings'
import definePlugin, { OptionType } from '@utils/types'
import { findStoreLazy } from '@webpack'
import { ChannelStore, PresenceStore, React } from '@webpack/common'
import './styles.css'
import { normalizePresenceStatus, PresenceObserver, type PresenceUpdateEvent } from './tracking/presence'
import { PresenceTracker } from './tracking/tracker'
import type { LastOnlineStore, PresenceStatus } from './types'
import { formatRelativeTime } from './utils/time'

const presenceObserver = new PresenceObserver()
const presenceTracker = new PresenceTracker()

const activeStatuses: PresenceStatus[] = ['online', 'idle', 'dnd']
const activeTracked = new Set<string>()

const settings = definePluginSettings({
    trackingMode: {
        type: OptionType.SELECT,
        description: 'Which users should be tracked',
        options: [
            { label: 'Selected users only', value: 'selected', default: true },
            { label: 'Top DMs', value: 'topDms' },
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

function getTopDmUserIds(count: number): string[] {
    const store = findStoreLazy('PrivateChannelSortStore') as { getPrivateChannelIds?: () => string[] } | undefined
    const channelIds = store?.getPrivateChannelIds?.() ?? []
    const result: string[] = []
    const seen = new Set<string>()

    for(const channelId of channelIds) {
        if(result.length >= count) break
        const channel = ChannelStore.getChannel(channelId)
        if(!channel || channel.type !== 1) continue

        const userId = typeof channel.getRecipientId === 'function'
            ? channel.getRecipientId()
            : channel.recipients?.[0]

        if(!userId || seen.has(userId)) continue
        seen.add(userId)
        result.push(userId)
    }

    return result
}

function getAllDmUserIds(): string[] {
    const store = findStoreLazy('PrivateChannelSortStore') as { getPrivateChannelIds?: () => string[] } | undefined
    const channelIds = store?.getPrivateChannelIds?.() ?? []
    const result: string[] = []
    const seen = new Set<string>()

    for(const channelId of channelIds) {
        const channel = ChannelStore.getChannel(channelId)
        if(!channel || channel.type !== 1) continue
        const userId = typeof channel.getRecipientId === 'function'
            ? channel.getRecipientId()
            : channel.recipients?.[0]

        if(!userId || seen.has(userId)) continue
        seen.add(userId)
        result.push(userId)
    }

    return result
}

function computeTrackedUserIds(): string[] {
    const mode = settings.store.trackingMode

    if(mode === 'selected') {
        return settings.store.trackedUserIds
            .split(/[\s,]+/)
            .map((id: string) => id.trim())
            .filter(Boolean)
    }

    if(mode === 'allDms') return getAllDmUserIds()

    return getTopDmUserIds(settings.store.topDmCount)
}

function refreshTrackedUsers() {
    const desired = new Set(computeTrackedUserIds())

    for(const userId of desired) {
        if(!presenceTracker.isTracking(userId)) presenceTracker.addUser(userId)
        activeTracked.add(userId)
    }

    for(const userId of Array.from(activeTracked)) {
        if(!desired.has(userId)) activeTracked.delete(userId)
    }
}

function scheduleSave() {
    if(saveTimer) return
    saveTimer = setTimeout(() => {
        saveTimer = null
        void DataStore.set('LastOnline_v1', presenceTracker.toStore())
    }, 5000)
}

async function flushSave() {
    if(saveTimer) {
        clearTimeout(saveTimer)
        saveTimer = null
    }
    await DataStore.set('LastOnline_v1', presenceTracker.toStore())
}

export default definePlugin({
    name: 'LastOnline',
    description: 'Track when Discord users were last observed online.',
    authors: [
        {
            name: 'AaryanKh',
            id: 0n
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
            for(const update of updates) {
                const observation = presenceObserver.observe(update)
                if(!observation) continue
                if(!activeTracked.has(observation.userId)) continue

                if(!presenceTracker.isTracking(observation.userId)) {
                    presenceTracker.addUser(observation.userId, observation.observedAt)
                }

                const lastSeen = presenceTracker.observe(observation)
                console.info('[LastOnline] Presence changed', observation)
                if(lastSeen) {
                    console.info('[LastOnline] Last seen updated', lastSeen)
                    scheduleSave()
                }

                if(observation.status === 'offline') void flushSave()
            }
        }
    },

    async start() {
        presenceObserver.clear()
        presenceTracker.clear()
        activeTracked.clear()

        const stored = await DataStore.get<LastOnlineStore>('LastOnline_v1')
        if(stored) presenceTracker.restoreFromStore(stored)

        refreshTrackedUsers()

        const userIds = PresenceStore.getUserIds()
        const statusCounts = {
            online: 0,
            idle: 0,
            dnd: 0,
            offline: 0,
            unknown: 0
        }

        for(const userId of userIds) {
            const status = normalizePresenceStatus(PresenceStore.getStatus(userId))
            statusCounts[status]++

            if(!activeTracked.has(userId)) continue

            presenceObserver.seed(userId, status)

            if(activeStatuses.includes(status)) {
                presenceTracker.initializeUser(userId, {
                    userId,
                    status,
                    observedAt: Date.now()
                })
            } else if(!presenceTracker.isTracking(userId)) {
                presenceTracker.addUser(userId)
            }
        }

        console.info('[LastOnline] Started')
        console.info('[LastOnline] Initial presence cache', {
            cachedUsers: userIds.length,
            trackedUsers: activeTracked.size,
            statusCounts
        })

        refreshTimer = setInterval(refreshTrackedUsers, 60000)
    },

    async stop() {
        if(refreshTimer) {
            clearInterval(refreshTimer)
            refreshTimer = null
        }
        presenceObserver.clear()
        await flushSave()
        presenceTracker.clear()
        activeTracked.clear()
        console.info('[LastOnline] Stopped')
    },

    getLastSeen(userId: string) {
        return presenceTracker.getLastSeen(userId)
    },

    isTracking(userId: string) {
        return activeTracked.has(userId)
    },

    shouldShowLastOnline(user: { id?: string } | null | undefined) {
        if(!settings.store.showLastOnline) return false
        if(!user?.id) return false
        if(!this.isTracking(user.id)) return false

        const lastSeen = this.getLastSeen(user.id)
        if(!lastSeen?.lastOnlineAt) return false

        if(settings.store.onlyWhenOffline) {
            const status = normalizePresenceStatus(PresenceStore.getStatus(user.id))
            if(status !== 'offline') return false
        }

        return true
    },

    buildLastOnline(user: { id?: string } | null | undefined) {
        if(!user?.id) return null
        const lastSeen = this.getLastSeen(user.id)
        if(!lastSeen?.lastOnlineAt) return null

        return React.createElement(
            'div',
            { className: 'lastonline' },
            'Last Online ',
            formatRelativeTime(lastSeen.lastOnlineAt)
        )
    }
})
