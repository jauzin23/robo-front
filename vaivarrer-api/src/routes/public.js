import { Router } from "express";

export function publicRoutes({ db }) {
  const router = Router();

  // GET /public/servers - Returns all servers and their logos for the login page
  router.get("/servers", async (req, res) => {
    try {
      const sql = `
        SELECT 
          id,
          name,
          logo_url
        FROM gta_servers
        ORDER BY name ASC
      `;
      const result = await db.query(sql);
      
      const servers = result.rows.map(row => ({
        id: row.id,
        name: row.name,
        logo_url: row.logo_url
      }));

      return res.json(servers);
    } catch (err) {
      return res.status(500).json({ error: "Falha ao carregar servidores" });
    }
  });

  return router;
}
