import CorridorPanel from '../components/CorridorPanel';
import { C } from '../components/ui';

// La page autonome du suivi de corridor: un titre, et les figures.
//
// Tout ce qui fait le travail vit dans CorridorPanel, parce que le Global ESG
// Dashboard montre exactement les memes figures sous son onglet Environment.
// Deux copies auraient diverge a la premiere correction.
export default function CorridorMonitoring() {
  return (
    <div className="min-h-screen" style={{ background: C.page }}>
      <div className="px-6 pt-6 pb-10 max-w-[1400px] mx-auto">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.01em] text-[#1E1C10]">
              Corridor Monitoring
            </h1>
            <p className="text-[13px] text-[#6b6450] mt-1 max-w-[70ch]">
              Les mesures environnementales extraites des rapports des consultants,
              pour LCCH sections 1 a 4 et SBS sections 1 (Sokoto) et 2 (Kebbi).
              Chaque valeur reste rattachee a sa page d&rsquo;origine.
            </p>
          </div>
        </div>

        <div className="mt-4">
          <CorridorPanel />
        </div>
      </div>
    </div>
  );
}
