'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { demoTickMs } from '../lib/demo-spot-market';
import { startDemoTrading, stepDemoTrading, type DemoTrading } from '../lib/demo-spot-orders';

type DemoWalletState = [DemoTrading, Dispatch<SetStateAction<DemoTrading>>];
const DemoWallet = createContext<DemoWalletState | null>(null);

export function DemoWalletProvider({ children }: { children: ReactNode }) {
  const wallet = useState(startDemoTrading);
  return <DemoWallet.Provider value={wallet}>{children}</DemoWallet.Provider>;
}

export function useDemoWallet() {
  const wallet = useContext(DemoWallet);
  if (!wallet) throw new Error('DemoWalletProvider is required');
  return wallet;
}

export function useDemoClock(enabled = true) {
  const wallet = useDemoWallet();
  const [{ paused }, setWallet] = wallet;
  useEffect(() => {
    if (!enabled || paused) return;
    const timer = window.setInterval(() => setWallet(stepDemoTrading), demoTickMs);
    return () => window.clearInterval(timer);
  }, [enabled, paused, setWallet]);
  return wallet;
}
