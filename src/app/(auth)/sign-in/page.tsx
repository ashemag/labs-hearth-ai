import HearthLogo from "@/components/HearthLogo";
import { SignInForm } from "@/features/auth/SignInForm";

export const metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-white">
      <div className="w-full max-w-sm mx-auto px-6 relative z-10">
        <div className="flex justify-center mb-10">
          <HearthLogo />
        </div>
        <SignInForm />
      </div>
    </div>
  );
}
