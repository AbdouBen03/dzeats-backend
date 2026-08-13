// Shape a menu_items row for the API (price comes back from pg as a string).
export const formatMenuItem = (item) => ({
  id: item.id,
  restaurant_id: item.restaurant_id,
  name: item.name,
  price: Number(item.price),
  is_hidden: item.is_hidden,
  image_url: item.image_url,
  category: item.category,
});
