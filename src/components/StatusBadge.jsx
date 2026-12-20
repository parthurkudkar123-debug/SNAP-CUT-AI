import { CheckCircle2, AlertCircle, Clock, Loader2, Archive } from 'lucide-react';
import { formatStatusLabel } from '../lib/format';

export function StatusBadge({ status }) {
  let Icon = Clock;
  let extraClass = '';
  let spin = false;

  switch (status) {
    case 'completed':
    case 'active':
      Icon = CheckCircle2;
      extraClass = 'status-completed';
      break;
    case 'failed':
    case 'halted':
    case 'cancelled':
      Icon = AlertCircle;
      extraClass = 'status-failed';
      break;
    case 'uploading':
    case 'validating':
    case 'processing':
      Icon = Loader2;
      extraClass = 'status-processing';
      spin = true;
      break;
    case 'expired':
      Icon = Archive;
      extraClass = 'status-expired';
      break;
    case 'pending':
    case 'authenticated':
    case 'created':
    case 'paused':
      Icon = Clock;
      extraClass = 'status-pending';
      break;
    default:
      Icon = Clock;
  }

  return (
    <span className={`status-badge ${extraClass}`}>
      <Icon size={13} className={spin ? 'spin' : undefined} aria-hidden="true" />
      <span>{formatStatusLabel(status)}</span>
    </span>
  );
}
