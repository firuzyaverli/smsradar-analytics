import { formatDisplayDateTime } from '../../utils/dates'

export function DateTime({ iso }) {
  return <time dateTime={iso}>{formatDisplayDateTime(iso)}</time>
}
