/** Mark SIOLIK untuk rail, navigasi publik, dan favicon berkaitan. */
export function BrandIcon({
  size = 40,
  className,
  priority = false,
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <img
      src="/brand/siolik-icon.png"
      alt=""
      width={size}
      height={size}
      className={className}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
    />
  );
}

/** Logo lengkap untuk area login dan halaman publik. */
export function BrandFull({
  width = 240,
  className,
  priority = false,
}: {
  width?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <img
      src="/brand/siolik-full.png"
      alt="SIOLIK - Sistem Informasi Operasional Laboratorium Ilmu Komputer"
      width={width}
      height={Math.round((width * 2) / 3)}
      className={className}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
    />
  );
}

/** Versi logo lengkap yang dipangkas area transparannya untuk header rail. */
export function BrandFullRail({
  width = 196,
  className,
  priority = false,
}: {
  width?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <img
      src="/brand/siolik-full-light.png"
      alt="SIOLIK - Sistem Informasi Operasional Laboratorium Ilmu Komputer"
      width={width}
      height={Math.round((width * 2) / 3)}
      className={className}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
    />
  );
}
