-- Owners who opened their account in the phone app can ask there for it to be closed.
ALTER TABLE "Tenant" ADD COLUMN "closeRequestedAt" TIMESTAMP(3);
