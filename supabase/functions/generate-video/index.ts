import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface GenerateVideoRequest {
  userId: string;
  prompt: string;
  imageUrl?: string;
  imageUrl2?: string;
  aspectRatio: string;
  duration: number;
  resolution: string;
  audioEnabled: boolean;
  historyId?: string;
  creditsAlreadyDeducted?: boolean;
}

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

    const { userId, prompt, imageUrl, imageUrl2, aspectRatio, duration, resolution, audioEnabled, historyId, creditsAlreadyDeducted }: GenerateVideoRequest = await req.json();

    const { data: user, error: userError } = await supabase
      .from("users")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: "User not found" }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const { data: priceData, error: priceError } = await supabase
      .from("credit_pricing")
      .select("price")
      .eq("duration", duration)
      .eq("audio_enabled", audioEnabled)
      .maybeSingle();

    if (priceError || !priceData) {
      return new Response(
        JSON.stringify({ error: "Invalid duration or pricing not configured" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const creditsNeeded = priceData.price;

    // Get all active API keys for this user, ordered by oldest first (FIFO)
    const { data: apiKeys, error: apiKeysError } = await supabase
      .from("api_keys")
      .select("*")
      .eq("user_id", userId)
      .eq("is_active", true)
      .gte("credits", creditsNeeded)
      .order("created_at", { ascending: true });

    let selectedApiKey = null;
    let submitData = null;
    let submitResponse = null;
    let useLegacyCredit = false;

    const durationStr = `${duration}s`;

    const payload: any = {
      prompt,
      aspect_ratio: aspectRatio,
      duration: durationStr,
      resolution,
      generate_audio: audioEnabled,
    };

    let endpoint = "fal-ai/veo3.1/fast";

    if (imageUrl && imageUrl2) {
      endpoint = "fal-ai/veo3.1/fast/first-last-frame-to-video";
      payload.first_frame_url = imageUrl;
      payload.last_frame_url = imageUrl2;
    } else if (imageUrl) {
      endpoint = "fal-ai/veo3.1/fast/image-to-video";
      payload.image_url = imageUrl;
    }

    const queueUrl = `https://queue.fal.run/${endpoint}`;

    // Try API keys from api_keys table first
    if (!apiKeysError && apiKeys && apiKeys.length > 0) {
      for (const apiKey of apiKeys) {
        try {
          submitResponse = await fetch(queueUrl, {
            method: "POST",
            headers: {
              "Authorization": `Key ${apiKey.api_key}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
          });

          submitData = await submitResponse.json();

          if (submitResponse.ok) {
            selectedApiKey = apiKey;
            break;
          }
        } catch (error) {
          console.error(`Failed to use API key ${apiKey.id}:`, error);
          continue;
        }
      }
    }

    // Fallback to legacy user.api_key and user.credits if no API key worked
    if (!selectedApiKey && user.api_key && user.credits >= creditsNeeded) {
      try {
        submitResponse = await fetch(queueUrl, {
          method: "POST",
          headers: {
            "Authorization": `Key ${user.api_key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });

        submitData = await submitResponse.json();

        if (submitResponse.ok) {
          useLegacyCredit = true;
        }
      } catch (error) {
        console.error("Failed to use legacy API key:", error);
      }
    }

    // If still no success, return error
    if (!selectedApiKey && !useLegacyCredit) {
      return new Response(
        JSON.stringify({
          error: submitData?.error || submitData?.message || "Kredit tidak cukup atau semua API key gagal. Silakan coba lagi atau hubungi admin."
        }),
        {
          status: submitResponse?.status || 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Extract request_id and response_url from fal.ai response
    const requestId = submitData.request_id || submitData.id;
    const responseUrl = submitData.response_url;

    let historyEntry;

    if (historyId) {
      // Update existing history entry
      const updateData: any = {
        request_id: requestId,
        response_url: responseUrl,
      };

      if (selectedApiKey) {
        updateData.api_key_id = selectedApiKey.id;
      }

      const { data, error: updateError } = await supabase
        .from("generation_history")
        .update(updateData)
        .eq("id", historyId)
        .select()
        .single();

      if (updateError || !data) {
        return new Response(
          JSON.stringify({ error: "Failed to update history entry" }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      historyEntry = data;
    } else {
      // Create new history entry (backward compatibility)
      const historyData: any = {
        user_id: userId,
        prompt,
        image_url: imageUrl,
        aspect_ratio: aspectRatio,
        duration,
        resolution,
        audio_enabled: audioEnabled,
        credits_used: creditsNeeded,
        status: "processing",
        request_id: requestId,
        response_url: responseUrl,
      };

      if (selectedApiKey) {
        historyData.api_key_id = selectedApiKey.id;
      }

      const { data, error: historyError } = await supabase
        .from("generation_history")
        .insert(historyData)
        .select()
        .single();

      if (historyError || !data) {
        return new Response(
          JSON.stringify({ error: "Failed to create history entry" }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      historyEntry = data;
    }

    // Deduct credits (only if not already deducted)
    if (!creditsAlreadyDeducted) {
      if (selectedApiKey) {
        await supabase
          .from("api_keys")
          .update({ credits: selectedApiKey.credits - creditsNeeded })
          .eq("id", selectedApiKey.id);
      } else if (useLegacyCredit) {
        await supabase
          .from("users")
          .update({ credits: user.credits - creditsNeeded })
          .eq("id", userId);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: "Video sedang diproses. Silakan tunggu beberapa saat.",
        historyId: historyEntry.id,
        requestId: requestId,
        usedApiKeyId: selectedApiKey?.id || null,
        usedLegacyCredit: useLegacyCredit,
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