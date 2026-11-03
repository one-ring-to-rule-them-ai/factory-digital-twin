/** All the sites: one card each. Opening one shows that site alone, in 3D or as its plan. */
import type { ReactNode } from 'react';
import { Building2 } from 'lucide-react';
import { leftOf, totalOf } from './model';
import { Dot, Empty, Status, usePlanOf } from './parts';
import { useGrafik } from './useGrafik';
import { useGrafikUi } from './useGrafikUi';
import { formatDate, formatN } from './words';

export default function SitesScreen({ head }: { head?: ReactNode }) {
  const s = useGrafik((x) => x.state)!;
  const plan = usePlanOf(s)!;
  const ui = useGrafikUi.getState();
  if (!s.projects.length) return <Empty title="ობიექტი ჯერ არ არის" />;
  return (
    <div className="gk-screen">
      <div className="gk-head">
        <h2>პროექტები</h2>
        {head}
      </div>
      <div className="gk-sites">
        {s.projects.map((p) => {
          const total = totalOf(p);
          const made = total - leftOf(p);
          const finish = plan.projects[p.id]?.finish;
          return (
            <button key={p.id} type="button" className="gk-site-card" onClick={() => ui.openProject(p.id)}>
              <span className="gk-site-top">
                <Building2 size={18} />
                <Dot color={p.color} />
                <b>{p.name}</b>
                <Status p={p} plan={plan} small />
              </span>
              <span className="gk-site-bar" role="img" aria-label={`${formatN(made)} / ${formatN(total)}`}>
                <i style={{ width: `${total ? Math.round((made / total) * 100) : 0}%`, background: p.color }} />
              </span>
              <span className="gk-site-foot">
                <span>
                  {formatN(made)} / {formatN(total)}
                </span>
                {finish && <span>მორჩება {formatDate(finish)}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
