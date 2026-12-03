import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { router } from '@/app/router';
import { useSession } from '@/auth/session';
import { TooltipProvider } from '@/components/ui/tooltip';
import { usePreferences } from '@/theme/preferences';
import '@/styles/globals.css';

const root = document.getElementById('root');
if (!root) throw new Error('Élément #root introuvable');

void usePreferences.getState().load();
void useSession.getState().bootstrap();

createRoot(root).render(
  <StrictMode>
    <TooltipProvider delayDuration={300}>
      <RouterProvider router={router} />
    </TooltipProvider>
  </StrictMode>,
);
