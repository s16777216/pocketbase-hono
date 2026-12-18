/// <reference path="../pb_data/types.d.ts" />
// 建立 orders collection：寫入權限鎖死（僅 Superuser / Hono 後端可寫），使用者僅可讀取自己的訂單

migrate((app) => {
  const users = app.findCollectionByNameOrId("users");

  const orders = new Collection({
    name: "orders",
    type: "base",
    listRule: "@request.auth.id != '' && user = @request.auth.id",
    viewRule: "@request.auth.id != '' && user = @request.auth.id",
    createRule: null, // 僅 Superuser 可寫
    updateRule: null,
    deleteRule: null,
    fields: [
      {
        name: "user",
        type: "relation",
        required: true,
        collectionId: users.id,
        maxSelect: 1,
      },
      {
        name: "amount",
        type: "number",
        required: true,
        onlyInt: true,
        min: 1,
      },
      {
        name: "status",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["pending", "paid", "cancelled"],
      },
      {
        name: "created",
        type: "autodate",
        onCreate: true,
        onUpdate: false,
      },
      {
        name: "updated",
        type: "autodate",
        onCreate: true,
        onUpdate: true,
      },
    ],
  });

  app.save(orders);
}, (app) => {
  const orders = app.findCollectionByNameOrId("orders");
  app.delete(orders);
});
