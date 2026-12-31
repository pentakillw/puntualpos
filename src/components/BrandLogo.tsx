interface BrandLogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  className?: string;
}

export function BrandLogo({
  variant = 'dark',
  size = 'md',
  showText = true,
  className = '',
}: BrandLogoProps) {
  if (!showText) {
    const iconSize =
      size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-14 w-14' : 'h-9 w-9';

    return (
      <span className={`inline-flex items-center justify-center select-none ${className}`}>
        <img
          src="/images/brand/icono.png"
          alt="PuntualPOS"
          draggable={false}
          className={`${iconSize} object-contain`}
        />
      </span>
    );
  }

  const horizontalHeight =
    size === 'sm' ? 'h-8' : size === 'lg' ? 'h-12' : 'h-10';

  const horizontalSrc =
    variant === 'light'
      ? '/images/brand/logo-horizontal-light.png'
      : '/images/brand/logo-horizontal-dark.png';

  return (
    <span className={`inline-flex items-center select-none ${className}`}>
      <img
        src={horizontalSrc}
        alt="PuntualPOS"
        draggable={false}
        className={`${horizontalHeight} w-auto object-contain`}
      />
    </span>
  );
}
