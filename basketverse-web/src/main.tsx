import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { router } from '@/app/router';
import { useSession } from '@/auth/session';
import { TooltipProvider } from '@/components/ui/tooltip';
import { isDegraded, probeCapabilities, useCapabilities } from '@/theme/motion';
import { usePreferences } from '@/theme/preferences';
import '@/styles/globals.css';

const root = document.getElementById('root');
if (!root) throw new Error('Élément #root introuvable');

void usePreferences.getState().load();
void useSession.getState().bootstrap();
probeCapabilities();

// Niveau d'animation effectif sur <html> : option « Réduire les animations » ou mode dégradé automatique.
const applyAnimations = () => {
  const reduced = usePreferences.getState().reducedMotion || isDegraded(useCapabilities.getState());
  document.documentElement.dataset.animations = reduced ? 'reduced' : 'full';
  // Motif lisible dans les outils de développement (diagnostic du mode dégradé).
  document.documentElement.dataset.degraded = useCapabilities.getState().degradedReason ?? '';
};
applyAnimations();
usePreferences.subscribe(applyAnimations);
useCapabilities.subscribe(applyAnimations);

createRoot(root).render(
  <StrictMode>
    <TooltipProvider delayDuration={300}>
      <RouterProvider router={router} />
    </TooltipProvider>
  </StrictMode>,
);
