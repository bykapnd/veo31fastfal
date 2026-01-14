import { useState, useEffect, useCallback } from 'react';
import { LogOut, Settings, Video, Image as ImageIcon, Loader } from 'lucide-react';
import { User, CreditPricing } from '../types';
import { supabase } from '../lib/supabase';
import History from './History';
import VideoPreview from './VideoPreview';
import AdminPanel from './AdminPanel';

interface DashboardProps {
  user: User;
  onLogout: () => void;
  onUserUpdate?: (user: User) => void;
}

export default function Dashboard({ user, onLogout, onUserUpdate }: DashboardProps) {
  const [prompt, setPrompt] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string>('');
  const [imageFile2, setImageFile2] = useState<File | null>(null);
  const [imagePreview2, setImagePreview2] = useState<string>('');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [duration, setDuration] = useState(8);
  const [resolution, setResolution] = useState('1080p');
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [previewVideo, setPreviewVideo] = useState<string | null>(null);
  const [currentCredits, setCurrentCredits] = useState(user.credits);
  const [pricing, setPricing] = useState<CreditPricing[]>([]);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [processingCount, setProcessingCount] = useState(0);

  const loadPricing = async () => {
    try {
      const { data, error } = await supabase
        .from('credit_pricing')
        .select('*')
        .order('duration', { ascending: true });

      if (!error && data) {
        setPricing(data);
      }
    } catch (err) {
      console.error('Error loading pricing:', err);
    }
  };

  const refreshUserData = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      let userCredits = 0;
      if (!error && data) {
        userCredits = Number(data.credits) || 0;
        if (onUserUpdate) {
          onUserUpdate(data);
        }
      }

      const { data: apiKeys, error: apiKeysError } = await supabase
        .from('api_keys')
        .select('credits')
        .eq('user_id', user.id)
        .eq('is_active', true);

      let apiKeyCredits = 0;
      if (!apiKeysError && apiKeys) {
        apiKeyCredits = apiKeys.reduce((sum, key) => sum + Number(key.credits), 0);
      }

      setCurrentCredits(userCredits + apiKeyCredits);

      if (!user.is_admin) {
        const { data: processingVideos, error: countError } = await supabase
          .from('generation_history')
          .select('id')
          .eq('user_id', user.id)
          .eq('status', 'processing');

        if (!countError && processingVideos) {
          setProcessingCount(processingVideos.length);
        }
      }
    } catch (err) {
      console.error('Error refreshing user data:', err);
    }
  }, [user.id, user.is_admin, onUserUpdate]);

  useEffect(() => {
    loadPricing();
    refreshUserData();

    const interval = setInterval(() => {
      refreshUserData();
    }, 10000);

    return () => clearInterval(interval);
  }, [refreshUserData]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setImageFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleImage2Change = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setImageFile2(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview2(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const clearImage = () => {
    setImageFile(null);
    setImagePreview('');
    if (aspectRatio === 'auto') {
      setAspectRatio('16:9');
    }
  };

  const clearImage2 = () => {
    setImageFile2(null);
    setImagePreview2('');
  };

  const getCreditCost = () => {
    const priceItem = pricing.find(p => p.duration === duration && p.audio_enabled === audioEnabled);
    return priceItem ? priceItem.price : 0.8;
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();

    const creditCost = getCreditCost();
    if (currentCredits < creditCost) {
      alert('Kredit tidak cukup!');
      return;
    }

    if (!user.is_admin) {
      const { data: processingVideos, error: countError } = await supabase
        .from('generation_history')
        .select('id')
        .eq('user_id', user.id)
        .eq('status', 'processing');

      if (!countError && processingVideos && processingVideos.length >= 5) {
        alert('Anda sudah memiliki 5 video yang sedang diproses. Silakan tunggu hingga selesai.');
        return;
      }
    }

    const currentPrompt = prompt;
    const currentImageFile = imageFile;
    const currentImageFile2 = imageFile2;
    const currentImagePreview = imagePreview;
    const currentImagePreview2 = imagePreview2;
    const currentAspectRatio = aspectRatio;
    const currentDuration = duration;
    const currentResolution = resolution;
    const currentAudioEnabled = audioEnabled;

    setLoading(true);

    try {
      let imageUrl = null;
      let imageUrl2 = null;

      if (currentImageFile) {
        const fileExt = currentImageFile.name.split('.').pop();
        const fileName = `${user.id}/${Date.now()}.${fileExt}`;

        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('images')
          .upload(fileName, currentImageFile, {
            cacheControl: '3600',
            upsert: false
          });

        if (uploadError) {
          throw new Error('Gagal upload gambar: ' + uploadError.message);
        }

        const { data: urlData } = supabase.storage
          .from('images')
          .getPublicUrl(fileName);

        imageUrl = urlData.publicUrl;
      }

      if (currentImageFile2) {
        const fileExt = currentImageFile2.name.split('.').pop();
        const fileName = `${user.id}/${Date.now()}_2.${fileExt}`;

        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('images')
          .upload(fileName, currentImageFile2, {
            cacheControl: '3600',
            upsert: false
          });

        if (uploadError) {
          throw new Error('Gagal upload gambar 2: ' + uploadError.message);
        }

        const { data: urlData } = supabase.storage
          .from('images')
          .getPublicUrl(fileName);

        imageUrl2 = urlData.publicUrl;
      }

      const { data: apiKeys, error: apiKeysError } = await supabase
        .from('api_keys')
        .select('*')
        .eq('user_id', user.id)
        .eq('is_active', true)
        .gte('credits', creditCost)
        .order('created_at', { ascending: true })
        .limit(1);

      let selectedApiKeyId = null;
      let creditsDeducted = false;

      if (!apiKeysError && apiKeys && apiKeys.length > 0) {
        const apiKey = apiKeys[0];
        const { error: deductError } = await supabase
          .from('api_keys')
          .update({ credits: apiKey.credits - creditCost })
          .eq('id', apiKey.id);

        if (!deductError) {
          selectedApiKeyId = apiKey.id;
          creditsDeducted = true;
        }
      }

      if (!creditsDeducted) {
        const { data: userData, error: userError } = await supabase
          .from('users')
          .select('credits')
          .eq('id', user.id)
          .maybeSingle();

        if (!userError && userData && userData.credits >= creditCost) {
          const { error: deductError } = await supabase
            .from('users')
            .update({ credits: userData.credits - creditCost })
            .eq('id', user.id);

          if (!deductError) {
            creditsDeducted = true;
          }
        }
      }

      if (!creditsDeducted) {
        throw new Error('Gagal memotong kredit. Silakan coba lagi.');
      }

      const historyData: any = {
        user_id: user.id,
        prompt: currentPrompt,
        image_url: imageUrl,
        image_url_2: imageUrl2,
        aspect_ratio: currentAspectRatio,
        duration: currentDuration,
        resolution: currentResolution,
        audio_enabled: currentAudioEnabled,
        credits_used: creditCost,
        status: 'processing',
      };

      if (selectedApiKeyId) {
        historyData.api_key_id = selectedApiKeyId;
      }

      const { data: tempHistory, error: tempError } = await supabase
        .from('generation_history')
        .insert(historyData)
        .select()
        .single();

      if (tempError) {
        throw new Error('Gagal membuat entry: ' + tempError.message);
      }

      setPrompt('');
      clearImage();
      clearImage2();
      setLoading(false);
      setHistoryRefreshKey(prev => prev + 1);
      refreshUserData();

      (async () => {
        try {
          const response = await fetch(
            `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-video`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
              },
              body: JSON.stringify({
                userId: user.id,
                prompt: currentPrompt,
                imageUrl,
                imageUrl2,
                aspectRatio: currentAspectRatio,
                duration: currentDuration,
                resolution: currentResolution,
                audioEnabled: currentAudioEnabled,
                historyId: tempHistory.id,
                creditsAlreadyDeducted: true,
              }),
            }
          );

          const result = await response.json();

          if (!response.ok) {
            await supabase
              .from('generation_history')
              .update({
                status: 'failed',
                error_message: result.error || 'Gagal generate video'
              })
              .eq('id', tempHistory.id);
          }
        } catch (err) {
          console.error('Background error:', err);
          await supabase
            .from('generation_history')
            .update({
              status: 'failed',
              error_message: err instanceof Error ? err.message : 'Terjadi kesalahan'
            })
            .eq('id', tempHistory.id);
        }
      })();

    } catch (err) {
      console.error('Error generating video:', err);
      alert(err instanceof Error ? err.message : 'Terjadi kesalahan');
      setLoading(false);
      refreshUserData();
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
      <nav className="bg-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center gap-3">
              <Video className="w-8 h-8 text-blue-600" />
              <h1 className="text-2xl font-bold text-gray-800">Google Veo 3.1 Fast</h1>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-sm font-medium text-gray-700">{user.username}</p>
                <p className="text-xs text-gray-600">
                  {currentCredits.toFixed(1)} credits
                </p>
              </div>

              {user.is_admin && (
                <button
                  onClick={() => setShowAdminPanel(true)}
                  className="bg-slate-700 hover:bg-slate-800 text-white p-2 rounded-lg transition-colors"
                  title="Admin Panel"
                >
                  <Settings className="w-5 h-5" />
                </button>
              )}

              <button
                onClick={onLogout}
                className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Logout
              </button>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="bg-white rounded-xl shadow-lg p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-6">Generate Video</h2>

            <form onSubmit={handleGenerate} className="space-y-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Prompt Text
                </label>
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Deskripsikan video yang ingin dibuat..."
                  rows={4}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                  required
                />
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
                <p className="text-sm text-blue-800 font-medium">Mode Generasi:</p>
                <ul className="text-xs text-blue-700 mt-2 space-y-1">
                  <li>• Tanpa gambar = <strong>Text to Video</strong></li>
                  <li>• 1 gambar = <strong>Image to Video</strong></li>
                  <li>• 2 gambar = <strong>First-Last Frame</strong></li>
                </ul>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Gambar 1 (First Frame)
                  </label>
                  {imagePreview ? (
                    <div className="relative">
                      <img
                        src={imagePreview}
                        alt="Preview 1"
                        className="w-full h-40 object-cover rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={clearImage}
                        className="absolute top-2 right-2 bg-red-600 hover:bg-red-700 text-white p-2 rounded-full transition-colors"
                      >
                        <ImageIcon className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center w-full h-40 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-blue-500 transition-colors">
                      <ImageIcon className="w-8 h-8 text-gray-400 mb-1" />
                      <span className="text-xs text-gray-600">Upload Gambar 1</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageChange}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Gambar 2 (Last Frame)
                  </label>
                  {imagePreview2 ? (
                    <div className="relative">
                      <img
                        src={imagePreview2}
                        alt="Preview 2"
                        className="w-full h-40 object-cover rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={clearImage2}
                        className="absolute top-2 right-2 bg-red-600 hover:bg-red-700 text-white p-2 rounded-full transition-colors"
                      >
                        <ImageIcon className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center w-full h-40 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-blue-500 transition-colors">
                      <ImageIcon className="w-8 h-8 text-gray-400 mb-1" />
                      <span className="text-xs text-gray-600">Upload Gambar 2</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImage2Change}
                        className="hidden"
                        disabled={!imageFile}
                      />
                    </label>
                  )}
                  {!imageFile && (
                    <p className="text-xs text-gray-500 mt-1">Upload Gambar 1 terlebih dahulu</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Aspect Ratio
                  </label>
                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value)}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  >
                    {imageFile && <option value="auto">Auto</option>}
                    <option value="16:9">16:9 (Landscape)</option>
                    <option value="9:16">9:16 (Portrait)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Duration
                  </label>
                  <select
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value))}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  >
                    <option value={4}>4s</option>
                    <option value={6}>6s</option>
                    <option value={8}>8s</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Resolution
                  </label>
                  <select
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value)}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="720p">720p</option>
                    <option value="1080p">1080p</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Generate Audio
                  </label>
                  <div className="flex items-center h-12 px-4 border border-gray-300 rounded-lg">
                    <input
                      type="checkbox"
                      checked={audioEnabled}
                      onChange={(e) => setAudioEnabled(e.target.checked)}
                      className="w-5 h-5 text-blue-600 focus:ring-2 focus:ring-blue-500 rounded"
                    />
                    <label className="ml-3 text-sm text-gray-700">
                      Enable Audio
                    </label>
                  </div>
                </div>
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-700">Biaya Generate:</span>
                  <span className="font-semibold text-blue-600">{getCreditCost()} credits</span>
                </div>
                <div className="flex justify-between text-sm mt-1">
                  <span className="text-gray-700">Sisa Kredit Setelah Generate:</span>
                  <span className="font-semibold text-gray-800">{(currentCredits - getCreditCost()).toFixed(1)} credits</span>
                </div>
              </div>

              {!user.is_admin && processingCount >= 5 && (
                <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 mb-4">
                  <p className="text-sm text-orange-800">
                    Anda sudah memiliki {processingCount} video yang sedang diproses. Silakan tunggu hingga selesai.
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || currentCredits < getCreditCost() || (!user.is_admin && processingCount >= 5)}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-4 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <Loader className="w-5 h-5 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Video className="w-5 h-5" />
                    Generate Video
                  </>
                )}
              </button>
            </form>
          </div>

          <History
            userId={user.id}
            onVideoClick={setPreviewVideo}
            onReusePrompt={setPrompt}
            refreshKey={historyRefreshKey}
          />
        </div>
      </main>

      {showAdminPanel && (
        <AdminPanel onClose={() => setShowAdminPanel(false)} currentUser={user} />
      )}

      {previewVideo && (
        <VideoPreview videoUrl={previewVideo} onClose={() => setPreviewVideo(null)} />
      )}
    </div>
  );
}
