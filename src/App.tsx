/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Navigate, Route, Routes } from 'react-router-dom';
import { AppBottomNav } from './components/layout/AppBottomNav';
import { AppHeader } from './components/layout/AppHeader';
import { StandaloneFooter } from './components/layout/StandaloneFooter';
import { StandaloneHeader } from './components/layout/StandaloneHeader';
import { StoreOverlays } from './components/overlays/StoreOverlays';
import { StoreProvider, useStore } from './context/StoreContext';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { HomePage } from './pages/HomePage';
import { OrderDetailPage } from './pages/OrderDetailPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { ProfilePage } from './pages/ProfilePage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { AuthProvider } from './context/AuthContext';
import { ShopPage } from './pages/ShopPage';
import { WhatsAppAuthCallbackPage } from './pages/WhatsAppAuthCallbackPage';

function StoreShell() {
  const { shellMode, cart } = useStore();

  return (
    <div className="flex justify-center items-center h-full w-full bg-[#E5E5EA]">
      {/* Root: flex column, height 100%, width 100%, max width 500px, overflow hidden */}
      <div className="relative flex flex-col h-full w-full max-w-[500px] overflow-hidden bg-[#F2F2F7] sm:border-x sm:border-black/10 sm:shadow-[0_20px_60px_rgba(0,0,0,0.14)]">
        {/* BRANCH 1: App (Header [Logo, Notification, Cart] -> MainContent -> BottomNav) */}
        {shellMode === 'app' && (
          <>
            <AppHeader />

            <main className="ios-scroll-area flex-1 overflow-y-auto overflow-x-hidden">
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/shop" element={<ShopPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/auth/whatsapp" element={<WhatsAppAuthCallbackPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </main>

            <AppBottomNav />
          </>
        )}

        {/* BRANCH 2: Standalone (Header [Back, Cart] -> MainContent -> BottomAction) */}
        {shellMode === 'standalone' && (
          <>
            <StandaloneHeader />

            <main className="ios-scroll-area flex-1 overflow-y-auto overflow-x-hidden">
              <Routes>
                <Route
                  path="/product/:groupId"
                  element={<ProductDetailPage />}
                />
                <Route path="/cart" element={<CartPage />} />
                <Route
                  path="/checkout"
                  element={
                    cart.length === 0 ? (
                      <Navigate to="/cart" replace />
                    ) : (
                      <CheckoutPage />
                    )
                  }
                />
                <Route path="/order/:orderId" element={<OrderDetailPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </main>

            <StandaloneFooter />
          </>
        )}

        {/* BRANCH 3: Overlays */}
        <StoreOverlays />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <StoreProvider>
        <StoreShell />
      </StoreProvider>
    </AuthProvider>
  );
}
