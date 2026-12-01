"use strict";

const { handleError, method, sendJson } = require("../server/http.cjs");
const { publicUrl } = require("../server/uploads.cjs");
const { supabaseFetch } = require("../server/supabase.cjs");

module.exports = async function handler(req, res) {
  try {
    method(req, ["GET"]);

    const [projects, updates, testimonials, settings] = await Promise.all([
      supabaseFetch(
        "/rest/v1/projects?select=id,slug,title,category,description,objectives,features,technologies,development_stages,project_status,cover_image_path,gallery_paths,live_url,repository_url,completion_date,featured,created_at&published=eq.true&archived=eq.false&order=featured.desc,created_at.desc&limit=50",
      ),
      supabaseFetch(
        `/rest/v1/project_updates?select=id,project_id,title,description,milestone,completion_percentage,image_paths,published_at,project:projects(title)&status=eq.PUBLISHED&published_at=lte.${encodeURIComponent(new Date().toISOString())}&order=published_at.desc&limit=50`,
      ),
      supabaseFetch(
        "/rest/v1/testimonials?select=id,customer_name,company,feedback,received_at&verified=eq.true&published=eq.true&order=received_at.desc&limit=30",
      ),
      supabaseFetch(
        "/rest/v1/site_settings?select=contact_email,whatsapp_primary,whatsapp_secondary,instagram_url,x_url,facebook_url,hero_eyebrow,hero_headline_primary,hero_headline_secondary,hero_description&id=eq.default&limit=1",
      ),
    ]);

    const result = {
      projects: (projects.data || []).map((project) => ({
        ...project,
        cover_image_url: publicUrl(project.cover_image_path),
        gallery_image_urls: (project.gallery_paths || []).map(publicUrl),
      })),
      updates: (updates.data || []).map((update) => ({
        ...update,
        image_urls: (update.image_paths || []).map(publicUrl),
      })),
      testimonials: testimonials.data || [],
      settings: (settings.data || [])[0] || null,
    };

    sendJson(res, 200, result, {
      "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
    });
  } catch (error) {
    handleError(res, error);
  }
};
