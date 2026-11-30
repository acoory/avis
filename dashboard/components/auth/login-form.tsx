"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { isAxiosError } from "axios";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authService } from "@/services/auth.service";
import { useAuthStore } from "@/stores/auth.store";

const loginSchema = z.object({
  email: z.string().email("Email invalide"),
  password: z.string().min(8, "Minimum 8 caracteres"),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginForm() {
  const router = useRouter();
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const setAuth = useAuthStore((state) => state.setAuth);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function onSubmit(values: LoginFormValues) {
    try {
      const response = await authService.login(values);
      setAuth(response);
      toast.success("Connexion reussie.", { duration: 1200 });
      router.replace("/dashboard");
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 401) {
        toast.error("Identifiants invalides ou compte inactif.");
      } else {
        toast.error("Connexion au serveur impossible. Réessaie dans un instant.");
      }
    }
  }

  function onInvalid() {
    toast.error("Verifie ton email et ton mot de passe.");
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Connexion</CardTitle>
        <CardDescription>Accedez au dashboard operationnel.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" method="post" onSubmit={handleSubmit(onSubmit, onInvalid)}>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" disabled={!isHydrated} {...register("email")} />
            {errors.email ? <p className="text-sm text-gray-500">{errors.email.message}</p> : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Mot de passe</Label>
            <Input id="password" type="password" autoComplete="current-password" disabled={!isHydrated} {...register("password")} />
            {errors.password ? <p className="text-sm text-gray-500">{errors.password.message}</p> : null}
          </div>

          <Button className="w-full" disabled={!isHydrated || isSubmitting} type="submit">
            {isSubmitting ? "Connexion..." : "Se connecter"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
