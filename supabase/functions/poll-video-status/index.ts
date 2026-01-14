import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const { data: processingVideos, error: fetchError } = await supabase
      .from("generation_history")
      .select("id, request_id, response_url, user_id, credits_used, api_key_id, image_url, image_url_2")
      .eq("status", "processing")
      .not("request_id", "is", null)
      .limit(50);

    if (fetchError || !processingVideos) {
      return new Response(
        JSON.stringify({ error: "Failed to fetch processing videos" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    let updated = 0;
    let failed = 0;
    let stillProcessing = 0;

    for (const video of processingVideos) {
      try {
        let apiKeyToUse = null;

        if (video.api_key_id) {
          const { data: apiKeyData, error: apiKeyError } = await supabase
            .from("api_keys")
            .select("api_key")
            .eq("id", video.api_key_id)
            .maybeSingle();

          if (!apiKeyError && apiKeyData && apiKeyData.api_key) {
            apiKeyToUse = apiKeyData.api_key;
          }
        }

        if (!apiKeyToUse) {
          const { data: userData, error: userError } = await supabase
            .from("users")
            .select("api_key")
            .eq("id", video.user_id)
            .maybeSingle();

          if (!userError && userData && userData.api_key) {
            apiKeyToUse = userData.api_key;
          }
        }

        if (!apiKeyToUse) {
          console.error(`No API key found for video ${video.id}`);
          continue;
        }

        if (!video.response_url) {
          console.error(`No response_url for video ${video.id}`);
          continue;
        }

        let resultData;

        try {
          console.log(`Fetching result for ${video.request_id} from ${video.response_url}`);
          const resultResponse = await fetch(video.response_url, {
            method: "GET",
            headers: {
              "Authorization": `Key ${apiKeyToUse}`,
            },
          });

          if (!resultResponse.ok) {
            console.error(`Failed to fetch result for ${video.request_id}: ${resultResponse.status}`);
            continue;
          }

          resultData = await resultResponse.json();
          console.log(`Result for ${video.request_id}:`, JSON.stringify(resultData));
        } catch (fetchError) {
          console.error(`Error fetching result for ${video.request_id}:`, fetchError);
          continue;
        }

        // Check if video is completed - fal.ai returns video.url when done
        let videoUrl = null;
        if (resultData.video?.url) {
          videoUrl = resultData.video.url;
        } else if (resultData.data?.video?.url) {
          videoUrl = resultData.data.video.url;
        } else if (resultData.output?.video?.url) {
          videoUrl = resultData.output.video.url;
        }

        if (videoUrl) {
          // Video is completed
          try {
            await supabase
              .from("generation_history")
              .update({
                video_url: videoUrl,
                status: "completed",
                completed_at: new Date().toISOString(),
              })
              .eq("id", video.id);

            updated++;
            console.log(`Updated video ${video.id} to completed with URL: ${videoUrl}`);
          } catch (completeError) {
            console.error(`Error processing completed video for ${video.request_id}:`, completeError);
          }
        } else if (resultData.status === "FAILED" || resultData.status === "ERROR" || resultData.error) {
          await supabase
            .from("generation_history")
            .update({ status: "failed" })
            .eq("id", video.id);

          if (video.api_key_id) {
            const { data: currentApiKey } = await supabase
              .from("api_keys")
              .select("credits")
              .eq("id", video.api_key_id)
              .maybeSingle();

            if (currentApiKey) {
              await supabase
                .from("api_keys")
                .update({ credits: currentApiKey.credits + video.credits_used })
                .eq("id", video.api_key_id);
            }
          } else {
            const { data: currentUser } = await supabase
              .from("users")
              .select("credits")
              .eq("id", video.user_id)
              .maybeSingle();

            if (currentUser) {
              await supabase
                .from("users")
                .update({ credits: currentUser.credits + video.credits_used })
                .eq("id", video.user_id);
            }
          }

          failed++;
        } else {
          stillProcessing++;
        }
      } catch (err) {
        console.error(`Error processing video ${video.id}:`, err);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        total: processingVideos.length,
        updated,
        failed,
        stillProcessing,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});