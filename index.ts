import definePlugin from '@utils/types'
import {
    PresenceObserver,
    type PresenceUpdateEvent
} from './tracking/presence'

const presenceObserver = new PresenceObserver()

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
                console.info('[LastOnline] Presence changed', observation)
            }
        }
    },

    start() {
        presenceObserver.clear()
        console.info('[LastOnline] Started')
    },

    stop() {
        presenceObserver.clear()
        console.info('[LastOnline] Stopped')
    }
})
