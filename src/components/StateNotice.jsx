import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export function StateNotice({ tone = 'neutral', title, message, action = null }) {
  let Icon = Info;
  let toneClass = '';

  if (tone === 'danger') {
    Icon = AlertCircle;
    toneClass = 'notice-danger';
  } else if (tone === 'warn') {
    Icon = AlertTriangle;
    toneClass = 'notice-warn';
  } else if (tone === 'accent') {
    Icon = CheckCircle2;
    toneClass = 'notice-accent';
  }

  return (
    <div className={`notice ${toneClass}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon size={18} className="notice-icon" aria-hidden="true" />
      <div className="notice-content">
        {title && <div className="notice-title">{title}</div>}
        <div>{message}</div>
        {action && <div style={{ marginTop: 12 }}>{action}</div>}
      </div>
    </div>
  );
}
