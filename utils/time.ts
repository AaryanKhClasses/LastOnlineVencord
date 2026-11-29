export function formatRelativeTime(timestamp: number, now = Date.now()): string {
    const elapsed = Math.max(0, now - timestamp)

    const seconds = Math.floor(elapsed / 1000)
    const minutes = Math.floor(seconds / 60)
    const hours = Math.floor(minutes / 60)
    const days = Math.floor(hours / 24)

    if(seconds < 60) return "Just now"
    if(minutes < 60) return `${minutes}m ago`

    if(hours < 24) {
        const remainingMinutes = minutes % 60
        if(remainingMinutes === 0) return `${hours}h ago`
        return `${hours}h ${remainingMinutes}m ago`
    }

    if(days < 30) {
        const remainingHours = hours % 24
        if(remainingHours === 0) return `${days}d ago`
        return `${days}d ${remainingHours}h ago`
    }

    return new Date(timestamp).toLocaleDateString()
}

export function formatTimestamp(timestamp: number): string {
    return new Date(timestamp).toLocaleString()
}
