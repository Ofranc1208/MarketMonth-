import { and, eq } from "drizzle-orm";

import { getDb } from "@/db";
import { brands, users } from "@/db/schema";
import {
  DEV_USER_EMAIL,
  DEV_USER_NAME,
  DEV_ZYNAVA_BRAND_KEY,
  ZYNAVA_NAME,
  ZYNAVA_WEBSITE,
} from "@/lib/dev/zynava-constants";

export async function ensureDevUserAndBrand(): Promise<{
  userId: string;
  brandId: string;
}> {
  const db = getDb();

  let [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, DEV_USER_EMAIL))
    .limit(1);

  if (!user) {
    [user] = await db
      .insert(users)
      .values({
        email: DEV_USER_EMAIL,
        name: DEV_USER_NAME,
      })
      .returning();
  } else if (user.name !== DEV_USER_NAME) {
    await db
      .update(users)
      .set({ name: DEV_USER_NAME })
      .where(eq(users.id, user.id));
  }

  let [brand] = await db
    .select()
    .from(brands)
    .where(
      and(eq(brands.devKey, DEV_ZYNAVA_BRAND_KEY), eq(brands.userId, user.id))
    )
    .limit(1);

  if (!brand) {
    // Also match owned brand by website if key missing (pre-migration rows)
    [brand] = await db
      .select()
      .from(brands)
      .where(
        and(
          eq(brands.userId, user.id),
          eq(brands.website, ZYNAVA_WEBSITE)
        )
      )
      .limit(1);

    if (brand) {
      await db
        .update(brands)
        .set({
          devKey: DEV_ZYNAVA_BRAND_KEY,
          name: ZYNAVA_NAME,
          updatedAt: new Date(),
        })
        .where(eq(brands.id, brand.id));
      brand = { ...brand, devKey: DEV_ZYNAVA_BRAND_KEY, name: ZYNAVA_NAME };
    }
  }

  if (!brand) {
    [brand] = await db
      .insert(brands)
      .values({
        userId: user.id,
        devKey: DEV_ZYNAVA_BRAND_KEY,
        name: ZYNAVA_NAME,
        website: ZYNAVA_WEBSITE,
      })
      .returning();
  } else {
    // Never claim another user's brand — we already scoped by userId.
    await db
      .update(brands)
      .set({
        name: ZYNAVA_NAME,
        website: ZYNAVA_WEBSITE,
        updatedAt: new Date(),
      })
      .where(and(eq(brands.id, brand.id), eq(brands.userId, user.id)));
  }

  return { userId: user.id, brandId: brand.id };
}
