import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { ForgotPasswordForm } from "@/components/auth/password-forms";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Wachtwoord vergeten",
};

export default function WachtwoordVergetenPage() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col px-4 py-12 sm:py-20">
      <Card className="shadow-raised">
        <CardHeader>
          <KeyRound aria-hidden="true" className="mb-2 h-6 w-6 text-primary" />
          <h1 className="text-xl font-semibold">Wachtwoord vergeten</h1>
          <CardDescription>
            Vul je e-mailadres in om een herstellink aan te vragen.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ForgotPasswordForm />
          <p className="mt-4 text-sm text-muted-foreground">
            Toch weer bedacht?{" "}
            <Link className="font-medium text-primary hover:underline" href="/login">
              Terug naar inloggen
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
