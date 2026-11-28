import { Suspense } from 'react';
import Link from 'next/link';
import { MailCheck } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

async function VerifyEmailContent({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const { email } = await searchParams;

  return (
    <Card className="w-full max-w-md text-center shadow-sm">
      <CardHeader className="space-y-2">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <MailCheck className="h-6 w-6" />
        </div>
        <CardTitle className="text-2xl font-bold">Verify your email</CardTitle>
        <CardDescription>
          We sent a verification link to{' '}
          <span className="font-semibold text-slate-900">
            {email || 'your inbox'}
          </span>
          .
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm text-slate-600">
        <p>
          Click the link in that email to activate your LoopLess account and
          automatically unlock any groups you have been invited to.
        </p>
        <p className="text-xs text-slate-500">
          You will not be able to sign in until your email is verified.
        </p>
      </CardContent>
      <CardFooter className="pt-2">
        <Link
          href="/login"
          className="inline-flex h-10 w-full items-center justify-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-100"
        >
          Back to Sign In
        </Link>
      </CardFooter>
    </Card>
  );
}

export default function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent px-4">
      <Suspense fallback={<div className="text-sm text-slate-500">Loading...</div>}>
        <VerifyEmailContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
