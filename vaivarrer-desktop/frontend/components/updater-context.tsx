"use client";
import { createContext, useContext, useState } from "react";

interface UpdaterContextValue {
  isReady: boolean;
  setReady: () => void;
}

const UpdaterContext = createContext<UpdaterContextValue>({
  isReady: false,
  setReady: () => {},
});

export function UpdaterProvider({ children }: { children: React.ReactNode }) {
  const [isReady, setIsReady] = useState(false);
  const setReady = () => setIsReady(true);
  return (
    <UpdaterContext.Provider value={{ isReady, setReady }}>
      {children}
    </UpdaterContext.Provider>
  );
}

export function useUpdaterContext() {
  return useContext(UpdaterContext);
}
