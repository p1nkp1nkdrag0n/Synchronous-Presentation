/// <reference types="vite/client" />

declare module "*.module.css" {
  const classes: Record<string, string>;
  export default classes;
}

declare module "lucide-react/dist/esm/icons/*" {
  import type { FC } from "react";
  import type { LucideProps } from "lucide-react";
  const Icon: FC<LucideProps>;
  export default Icon;
}
