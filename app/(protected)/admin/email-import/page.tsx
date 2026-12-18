import Link from 'next/link';
import EmailImportQueue from '@/components/email-import/email-import-queue';

export default function EmailImportPage() {
  return (
    <div className='space-y-4'>
      <div>
        <Link href='/admin' className='text-sm text-muted-foreground underline'>
          Back to admin
        </Link>
        <h2 className='text-xl font-semibold'>Email import</h2>
        <p className='text-sm text-muted-foreground'>
          Figures pulled from emails, waiting for you to approve. Approved rows become updates marked as reviewed.
        </p>
      </div>
      <EmailImportQueue />
    </div>
  );
}
