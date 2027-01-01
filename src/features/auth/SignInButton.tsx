import { LiquidMetal } from "@paper-design/shaders-react";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

interface SignInButtonProps {
  label: string;
  pendingLabel: string;
  pending: boolean;
}

export function SignInButton({ label, pendingLabel, pending }: SignInButtonProps) {
  const [ready, setReady] = useState(false);
  const [showShader, setShowShader] = useState(false);

  useEffect(() => {
    // Before hydration a native form submission would POST to the page itself.
    setReady(true);
    // The decorative shader requires WebGL 2. The submit button must work without it.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setShowShader(Boolean(document.createElement("canvas").getContext("webgl2")));
  }, []);

  return (
    <button
      type="submit"
      disabled={!ready || pending}
      aria-busy={pending}
      className="group w-full h-12 relative rounded-lg overflow-hidden bg-gray-500 disabled:opacity-50 disabled:cursor-wait"
    >
      {showShader && (
        <LiquidMetal
          aria-hidden="true"
          shape="none"
          scale={1.5}
          rotation={0}
          speed={1}
          softness={0.05}
          repetition={1.5}
          shiftRed={0.3}
          shiftBlue={0.3}
          distortion={0.1}
          contour={0.4}
          angle={90}
          colorTint="#FFFFFF"
          className="absolute inset-0 w-full h-full bg-[#AAAAAC] transition-[filter] group-hover:brightness-50"
        />
      )}
      <span className="absolute inset-[3px] rounded-md bg-white group-hover:opacity-0 transition-opacity duration-200" />
      <span className="relative flex items-center justify-center gap-2 font-medium text-gray-500 text-embossed group-hover:text-white transition-colors duration-200">
        {pending && <Loader2 aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" />}
        {pending ? pendingLabel : label}
      </span>
    </button>
  );
}
