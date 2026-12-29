import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';
import Landing from './routes/Landing';
import JavaScriptCompiler from './routes/JavaScriptCompiler';
import ReactPlayground from './routes/ReactPlayground';
import PythonCompiler, { PYTHON_COMPILER_PATH } from './routes/PythonCompiler';
import NotFound from './routes/NotFound';
import SessionRoute from './routes/SessionRoute';
import LegalPage from './routes/LegalPage';
import MyRooms from './routes/MyRooms';
import PublishedRoute from './routes/PublishedRoute';
import Explore from './routes/Explore';
import Review from './routes/Review';
import { ThemeProvider } from './features/theme/ThemeProvider';
import ScanlineOverlay from './features/theme/ScanlineOverlay';
import { RoomTransitionProvider } from './features/transition/RoomTransitionProvider';
import RoomTransitionOverlay from './features/transition/RoomTransitionOverlay';

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <ScanlineOverlay />
        <RoomTransitionProvider>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/javascript-compiler" element={<JavaScriptCompiler />} />
            <Route path="/react-playground" element={<ReactPlayground />} />
            <Route path={PYTHON_COMPILER_PATH} element={<PythonCompiler />} />
            <Route path="/code/:sessionId" element={<SessionRoute />} />
            <Route path="/p/:publishId" element={<PublishedRoute />} />
            <Route path="/explore" element={<Explore />} />
            <Route path="/review" element={<Review />} />
            <Route path="/review/:publishId" element={<Review />} />
            <Route path="/my-rooms" element={<MyRooms />} />
            <Route path="/privacy" element={<LegalPage kind="privacy" />} />
            <Route path="/terms" element={<LegalPage kind="terms" />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          <RoomTransitionOverlay />
        </RoomTransitionProvider>
      </ThemeProvider>
      <Analytics />
    </BrowserRouter>
  );
}
