export default async function ShopPage({ params }: { params: Promise<{ filters?: string[] }> }) {
  const { filters = [] } = await params;
  return <h1>Shop {filters.length}</h1>;
}
