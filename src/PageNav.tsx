// Only the open page needs SVG thumbnails. Picks always cover the full list.
export const pageSize = 48
export function PageNav({
  fr,
  page,
  total,
  change,
  disabled = false,
}: {
  fr: boolean
  page: number
  total: number
  change: (page: number) => void
  disabled?: boolean
}) {
  const pages = Math.ceil(total / pageSize)
  if (pages < 2) return null
  return (
    <div className="row pages">
      <button className="choose" disabled={disabled || page === 0} onClick={() => change(page - 1)}>
        {fr ? 'Précédent' : 'Previous'}
      </button>
      <span>
        Page {page + 1} / {pages}
      </span>
      <button
        className="choose"
        disabled={disabled || page + 1 >= pages}
        onClick={() => change(page + 1)}
      >
        {fr ? 'Suivant' : 'Next'}
      </button>
    </div>
  )
}
