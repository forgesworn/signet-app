import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import { VersionBadge } from './components/VersionBadge';
import { App } from './App';
import { CarouselArrowProvider } from './components/CarouselArrowContext';
import { DesktopFrame } from './components/DesktopFrame';
import { PortraitLayout } from './components/PortraitLayout';
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/playfair-display/wght.css';
import '@fontsource-variable/playfair-display/wght-italic.css';
import '@fontsource-variable/geist-mono/wght.css';
import './styles/global.css';
import './styles/carousel.css';
import './styles/qr-scanner.css';
import './styles/desktop-frame.css';
import './styles/known-places.css';
import './styles/brand.css';
import './styles/persona-home.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <PortraitLayout>
        <CarouselArrowProvider>
          <DesktopFrame>
            <App />
          </DesktopFrame>
        </CarouselArrowProvider>
      </PortraitLayout>
      {import.meta.env.DEV && <VersionBadge />}
    </ErrorBoundary>
  </StrictMode>
);
