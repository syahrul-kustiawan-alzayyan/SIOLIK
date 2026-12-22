import "../css/app.css";

import { createInertiaApp } from "@inertiajs/react";
import { createRoot } from "react-dom/client";
import Chrome from "@/components/Chrome";

/**
 * Titik masuk Inertia: setiap halaman React di `resources/js/pages` dipetakan
 * dari nama yang dipanggil `Inertia::render()` di routes/web.php.
 */
const pages = import.meta.glob("./pages/**/*.tsx", { eager: true }) as Record<
  string,
  { default: React.ComponentType<any> }
>;

createInertiaApp({
  title: (title) =>
    title
      ? `${title} – SIOLIK Ilkom ITG`
      : "SIOLIK - Sistem Informasi Operasional Laboratorium Ilmu Komputer",
  resolve: (name) => {
    const page = pages[`./pages/${name}.tsx`];
    if (!page) {
      throw new Error(`Halaman Inertia tidak ditemukan: ${name}`);
    }
    return page;
  },
  setup({ el, App, props }) {
    createRoot(el).render(
      <App {...props}>
        {({ Component, key, props: pageProps }) => (
          <Chrome>
            <Component key={key} {...pageProps} />
          </Chrome>
        )}
      </App>,
    );
  },
});
