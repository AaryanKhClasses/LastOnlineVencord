import definePlugin from '@utils/types'
import { PresenceStore } from '@webpack/common'
import { normalizePresenceStatus, PresenceObserver, type PresenceUpdateEvent } from './tracking/presence'
import { PresenceTracker } from './tracking/tracker'

const presenceObserver = new PresenceObserver()
const presenceTracker = new PresenceTracker()

export default definePlugin({
    name: 'LastOnline',
    description: 'Track when Discord users were last observed online.',
    authors: [
        {
            name: 'AaryanKh',
            id: 0n
        }
    ],

    flux: {
        PRESENCE_UPDATES({ updates }: PresenceUpdateEvent) {
            for(const update of updates) {
                const observation = presenceObserver.observe(update)
                if(!observation) continue

                const lastSeen = presenceTracker.observe(observation)
                console.info('[LastOnline] Presence changed', observation)
                if(lastSeen) console.info('[LastOnline] Last seen updated', lastSeen)
            }
        }
    },

    start() {
        presenceObserver.clear()
        presenceTracker.clear()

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
            presenceObserver.seed(userId, status)
        }

        console.info('[LastOnline] Started')
        console.info('[LastOnline] Initial presence cache', {
            cachedUsers: userIds.length,
            statusCounts
        })
    },

    stop() {
        presenceObserver.clear()
        presenceTracker.clear()
        console.info('[LastOnline] Stopped')
    }
})
