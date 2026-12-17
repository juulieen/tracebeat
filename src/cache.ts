// Allocate only on first use. Reinserting a hit keeps the least recently
// used key at the front even on a seek backwards or a jump to the end.
export function boundedCache<K, V>(
  capacity: number,
  create: (key: K) => V,
  release: (value: V) => void,
) {
  const entries = new Map<K, V>()
  return (key: K) => {
    if (entries.has(key)) {
      const value = entries.get(key)!
      entries.delete(key)
      entries.set(key, value)
      return value
    }
    if (entries.size >= capacity) {
      const oldest = entries.keys().next().value!
      release(entries.get(oldest)!)
      entries.delete(oldest)
    }
    const value = create(key)
    entries.set(key, value)
    return value
  }
}
