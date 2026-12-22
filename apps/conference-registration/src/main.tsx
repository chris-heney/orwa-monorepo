import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AppContextProvider from "./AppContextProvider.tsx";
import { resolveConferenceInUrl } from "./helpers/resolvedConference";

const queryClient = new QueryClient();

const render = () =>
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <AppContextProvider>
          <App />
        </AppContextProvider>
      </QueryClientProvider>
    </React.StrictMode>
  );

// Point the URL at this year's conference row before anything reads it.
void resolveConferenceInUrl({
  endpoint: import.meta.env.VITE_API_ENDPOINT,
  apiKey: import.meta.env.VITE_API_KEY,
  defaultSlug: "/equipment-expo/",
}).finally(render);
