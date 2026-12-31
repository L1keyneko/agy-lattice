// AGY Lattice - UI Primitives, Icons, Hover-Intent Menus, Native <dialog> Modals & Toasts
(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const HOVER_INTENT_MS = 150;
  const DEFAULT_STROKE_WIDTH = '1.75';
  const NATIVE_MENU_CLASS =
    'agy-overlay surface-glass bg-card text-foreground rounded-[10px] border border-border shadow-md outline-none no-focus-ring min-w-[160px] scrollbar-none flex flex-col p-1 gap-px min-w-[180px] fixed lt-popup';
  const NATIVE_MENU_ITEM_CLASS =
    'agy-overlay-item group w-full pr-2 pl-2 [&:has(>svg:first-child)]:pl-1.5 [&:has(>[data-icon]:first-child)]:pl-1.5 [&:has(>.material-symbols-outlined:first-child)]:pl-1.5 text-left text-compact cursor-pointer data-[disabled]:cursor-not-allowed outline-none no-focus-ring transition-colors select-none flex items-center rounded-md pointer-coarse:min-h-11 data-[disabled]:opacity-50 py-1 gap-1.5 focus:bg-secondary focus:text-foreground data-[highlighted]:bg-secondary data-[highlighted]:text-foreground text-secondary-foreground lt-popup-item';
  const NATIVE_MENU_SEP_CLASS = 'h-px bg-border my-1 -mx-1 lt-popup-sep';
  const NATIVE_ICON_BTN_CLASS = 'agy-button agy-button-icon-sm lt-icon-btn';
  const NATIVE_DIALOG_CLASS = 'agy-dialog lt-dialog no-focus-ring';
  const NATIVE_TOAST_CLASS = 'agy-toast lt-toast';
  const NATIVE_HOVER_CARD_CLASS =
    'agy-overlay surface-glass bg-card text-foreground rounded-[10px] border border-border shadow-md fixed lt-hover-card';

  const NO_TRANSLATE_ATTRS = [
    ['translate', 'no'],
    ['data-no-translate', 'true'],
    ['data-ag-localization-skip', 'true'],
    ['data-agy-no-translate', 'true'],
    ['data-lattice-owned', '1'],
  ];

  // Antigravity 原生矢量图标定义（100% 同源于宿主内置 Google Material Symbols 300 960x960 fill="currentColor" 体系；
  // 若运行时从宿主原生 DOM 采集到对应 SVG，则优先克隆原生）
  const mp = (d, viewBox = '0 -960 960 960') => ({
    viewBox,
    fill: 'currentColor',
    shapes: [{ tag: 'path', attrs: { d } }],
  });

  const NATIVE_ICONS = {
    // Antigravity: StacksIcon (L1 Space 容器图标)
    space: mp(
      'M480-412.31L60.39-636.15L480-860L900-636.15L480-412.31Zm0,156.15L83.39-467.38l62.84-34.46L480-324.46L814.15-501.85L877-467.38L480-256.16ZM480-100L83.39-311.23l62.84-34.46L480-168.31L814.15-345.69L877-311.23L480-100Zm0-380.61L774.92-636.15L480-791.69L185.46-636.15L480-480.61Zm0.38-155.54Z'
    ),
    // Material Symbols 400: stack_group (新建空间)
    spaceAdd: mp(
      'M380-80q-24.75 0-42.37-17.63Q320-115.25 320-140v-180H140q-24.75 0-42.37-17.63Q80-355.25 80-380v-440q0-24.75 17.63-42.38Q115.25-880 140-880h440q24.75 0 42.38 17.62Q640-844.75 640-820v180h180q24.75 0 42.38 17.62Q880-604.75 880-580v440q0 24.75-17.62 42.37Q844.75-80 820-80H380Zm0-60h440v-440H580v-240H140v440h240v240Zm100-340Z'
    ),
    // Antigravity: sidebar-add-project-button 原生「新建工作区」图标
    addProject: {
      viewBox: '0 0 24 24',
      fill: 'none',
      shapes: [
        {
          tag: 'path',
          attrs: {
            d: 'M4 18V6V10.3672V10V18ZM4.30775 19.5C3.80258 19.5 3.375 19.325 3.025 18.975C2.675 18.625 2.5 18.1974 2.5 17.6922V6.30775C2.5 5.80258 2.675 5.375 3.025 5.025C3.375 4.675 3.80258 4.5 4.30775 4.5H9.05C9.291 4.5 9.52275 4.54683 9.74525 4.6405C9.96758 4.734 10.1608 4.86283 10.325 5.027L11.798 6.5H19.6923C20.1974 6.5 20.625 6.675 20.975 7.025C21.325 7.375 21.5 7.80258 21.5 8.30775V10.3172C21.5 10.5301 21.4282 10.7083 21.2845 10.852C21.141 10.9955 20.9628 11.0672 20.75 11.0672C20.5372 11.0672 20.359 10.9955 20.2155 10.852C20.0718 10.7083 20 10.5301 20 10.3172V8.30775C20 8.21792 19.9712 8.14417 19.9135 8.0865C19.8558 8.02883 19.7821 8 19.6923 8H11.1845L9.1845 6H4.30775C4.21792 6 4.14417 6.02883 4.0865 6.0865C4.02883 6.14417 4 6.21792 4 6.30775V17.6922C4 17.7821 4.02883 17.8558 4.0865 17.9135C4.14417 17.9712 4.21792 18 4.30775 18H11.3942C11.6071 18 11.7853 18.0718 11.9288 18.2155C12.0724 18.359 12.1442 18.5372 12.1442 18.75C12.1442 18.9628 12.0724 19.141 11.9288 19.2845C11.7853 19.4282 11.6071 19.5 11.3942 19.5H4.30775Z',
            fill: 'currentColor',
          },
        },
        {
          tag: 'path',
          attrs: {
            d: 'M17.5 20V17.75H15.25C15.0372 17.75 14.859 17.6782 14.7155 17.5345C14.5718 17.391 14.5 17.2128 14.5 17C14.5 16.7872 14.5718 16.609 14.7155 16.4655C14.859 16.3218 15.0372 16.25 15.25 16.25H17.5V14C17.5 13.7872 17.5718 13.609 17.7155 13.4655C17.859 13.3218 18.0372 13.25 18.25 13.25C18.4628 13.25 18.641 13.3218 18.7845 13.4655C18.9282 13.609 19 13.7872 19 14V16.25H21.25C21.4628 16.25 21.641 16.3218 21.7845 16.4655C21.9282 16.609 22 16.7872 22 17C22 17.2128 21.9282 17.391 21.7845 17.5345C21.641 17.6782 21.4628 17.75 21.25 17.75H19V20C19 20.2128 18.9282 20.391 18.7845 20.5345C18.641 20.6782 18.4628 20.75 18.25 20.75C18.0372 20.75 17.859 20.6782 17.7155 20.5345C17.5718 20.391 17.5 20.2128 17.5 20Z',
            fill: 'currentColor',
          },
        },
      ],
    },
    // Antigravity: FolderRoundedIcon (工作区收起态)
    folder: mp(
      'M172.31-180Q142-180 121-201t-21-51.31V-707.69Q100-738 121-759t51.31-21H362q14.46,0 27.81,5.62T413-758.92L471.92-700H787.69Q818-700 839-679t21,51.31v375.38Q860-222 839-201t-51.31,21H172.31Zm0-60H787.69q5.39,0 8.85-3.46t3.46-8.85V-627.69q0-5.39-3.46-8.85T787.69-640H447.38l-76.54-76.54q-1.92-1.92-4.04-2.69T362.38-720H172.31q-5.39,0-8.85,3.46T160-707.69v455.38q0,5.39 3.46,8.85t8.85,3.46ZM160-240q0,0 0-3.46t0-8.85V-707.69q0-5.39 0-8.85t0-3.46t0,0.77t0,2.69V-640q0,0 0,3.46t0,8.85v375.38q0,5.39 0,8.85t0,3.46Z'
    ),
    // Antigravity: FolderOpenRoundedIcon (工作区展开态)
    folderOpen: mp(
      'M170-180q-29.15,0-49.58-20.42T100-250V-707.69q0-29.15 21.58-50.73T172.31-780H362q14.46,0 27.81,5.62T413-758.92L471.92-700H826.54q12.77,0 21.38,8.62T856.54-670t-8.62,21.38T826.54-640H447.38l-80-80H172.31q-5.39,0-8.85,3.46T160-707.69V-240q0-5.39 2.12-4.04t5.58,3.27l77.85-259.92q7.23-23.31 26.62-37.46t43.08-14.15H829.69q36.77,0 58.35,29.23t11.35,63.77L830.46-229.69q-6.85,22.54-25.65,36.11T763.08-180H170Zm60.54-60h531q4.23,0 7.5-2.31t4.42-6.54l68.15-227.69q1.92-6.15-1.92-10.96t-10-4.81H315.23q-4.23,0-7.5,2.31t-4.42,6.54L230.54-240ZM160-500.08V-707.69q0-5.39 0-8.85t0-3.46v80q0,0 0,39.77t0,100.15ZM230.54-240l72.77-243.46q1.15-4.23 1.92-6.54t0.77-2.31t-1.35,4.81t-3.27,10.96L233.23-248.85q-1.15,4.23-1.92,6.54T230.54-240Z'
    ),
    // Material Symbols 300: subject (主题图标)
    topic: mp(
      'M160-200v-52.31h400V-200H160Zm0-169.23v-52.31h640v52.31H160Zm0-169.23v-52.31h640v52.31H160Zm0-169.23V-760h640v52.31H160Z'
    ),
    // Material Symbols 300: playlist_add (新建主题)
    topicAdd: mp(
      'M140-330v-60h280v60H140Zm0-160v-60h440v60H140Zm0-160v-60h440v60H140Zm510 490v-170H480v-60h170v-170h60v170h170v60H710v170h-60Z'
    ),
    // Antigravity: ChatBubbleIcon
    chat: mp(
      'M100-118.46V-787.69Q100-818 121-839t51.31-21H787.69Q818-860 839-839t21,51.31v455.38Q860-302 839-281t-51.31,21H241.54L100-118.46ZM216-320H787.69q4.62,0 8.46-3.85t3.85-8.46V-787.69q0-4.62-3.85-8.46T787.69-800H172.31q-4.62,0-8.46,3.85T160-787.69v523.08L216-320Zm-56,0V-787.69q0-4.62 0-8.46t0-3.85t0,3.85t0,8.46v455.38q0,4.62 0,8.46t0,3.85Z'
    ),
    // Antigravity: ChevronRightRoundedIcon (旋转 90deg 即原生 KeyboardArrowDownRoundedIcon)
    chevronRight: mp(
      'M517.85-480L354.92-642.92q-8.31-8.31-8.5-20.88t8.5-21.27T376-693.77t21.08,8.69L576.85-505.31q5.62,5.62 7.92,11.85T587.08-480t-2.31,13.46t-7.92,11.85L397.08-274.92q-8.31,8.31-20.88,8.5t-21.27-8.5T346.23-296t8.69-21.08L517.85-480Z'
    ),
    // Antigravity: AddIcon
    plus: mp(
      'M450-450H250q-12.75,0-21.37-8.63T220-480.01t8.62-21.37T250-510H450V-710q0-12.75 8.63-21.37T480.01-740t21.37,8.62T510-710v200H710q12.75,0 21.37,8.63T740-479.99t-8.62,21.37T710-450H510v200q0,12.75-8.63,21.37T479.99-220t-21.37-8.62T450-250V-450Z'
    ),
    // Antigravity: MoreVertIcon (原生侧栏会话/工作区「更多」均为竖三点)
    moreHoriz: mp(
      'M480-189.23q-24.75,0-42.37-17.62T420-249.23t17.62-42.37T480-309.23t42.37,17.62T540-249.23t-17.62,42.37T480-189.23ZM480-420q-24.75,0-42.37-17.62T420-480t17.62-42.37T480-540t42.37,17.62T540-480t-17.62,42.37T480-420Zm0-230.77q-24.75,0-42.37-17.62T420-710.77t17.62-42.37T480-770.77t42.37,17.62T540-710.77t-17.62,42.37T480-650.77Z'
    ),
    // Antigravity: ArchiveIcon
    archive: mp(
      'M480-256.16L626.15-402.31L584-444.46l-74,74v-178H450v178l-74-74l-42.15,42.15L480-256.16ZM200-643.85v431.54q0,5.39 3.46,8.85t8.85,3.46H747.69q5.39,0 8.85-3.46t3.46-8.85V-643.85H200ZM215.39-140q-29.92,0-52.65-22.73T140-215.39V-679.77q0-12.85 4.12-24.5t12.35-21.5l56.15-67.92q9.85-12.85 24.62-19.58T268.46-820h422.3q16.46,0 31.42,6.73T747-793.69L803.54-725q8.23,9.85 12.35,21.69T820-678.61v463.23q0,29.92-22.73,52.65T744.61-140H215.39Zm0.23-563.84H744l-43.62-51.92q-1.92-1.92-4.42-3.08T690.77-760H268.85q-2.69,0-5.19,1.15t-4.42,3.08l-43.62,51.92ZM480-421.92Z'
    ),
    // Antigravity: DeleteIcon
    trash: mp(
      'M292.31-140q-29.92,0-51.11-21.19T220-212.31V-720H180v-60H360v-35.38H600V-780H780v60H740v507.69Q740-182 719-161t-51.31,21H292.31ZM680-720H280v507.69q0,5.39 3.46,8.85t8.85,3.46H667.69q4.62,0 8.46-3.85t3.85-8.46V-720ZM376.16-280h60V-640h-60v360Zm147.69,0h60V-640h-60v360ZM280-720v507.69q0,5.39 0,8.85t0,3.46t0-3.46t0-8.85V-720Z'
    ),
    // Antigravity: EditIcon
    edit: mp(
      'M200-200h50.46L659.92-609.46l-50.46-50.46L200-250.46V-200Zm-60,60V-275.38L667.62-802.77q9.07-8.24 20.04-12.74T710.65-820t23.31,4.27t19.97,13.58l48.85,49.46q9.31,8.69 13.27,20T820-710.07q0,12.07-4.12,23.03T802.77-667L275.38-140H140ZM760.38-710.15l-50.23-50.23l50.23,50.23Zm-126.13,75.9l-24.79-25.67l50.46,50.46l-25.67-24.79Z'
    ),
    // Material Symbols 400: star_shine (菜单项：局部标记 Stick，区别于原生全局 Pin 图钉 KeepIcon)
    stick: mp(
      'M852-226 746-332l42-42 106 106-42 42ZM708-706l-42-42 106-106 42 42-106 106Zm-456 0L146-812l42-42 106 106-42 42ZM108-226l-42-42 106-106 42 42-106 106Zm215-19 157-94 157 95-42-178 138-120-182-16-71-168-71 167-182 16 138 120-42 178Zm-90 125 65-281L80-590l288-25 112-265 112 265 288 25-218 189 65 281-247-149-247 149Zm247-365Z'
    ),
    // Material Symbols 400: star_shine-fill (行内已标记态)
    stickFilled: mp(
      'M852-226 746-332l42-42 106 106-42 42ZM708-706l-42-42 106-106 42 42-106 106Zm-456 0L146-812l42-42 106 106-42 42ZM108-226l-42-42 106-106 42 42-106 106Zm125 106 65-281L80-590l288-25 112-265 112 265 288 25-218 189 65 281-247-149-247 149Z'
    ),
    // Antigravity: KeepIcon (原生全局置顶 Pin)
    pin: mp(
      'M620-471.54L691.54-400v60H510v220L480-90l-30-30V-340H268.46v-60L340-471.54V-760H300v-60H660v60H620v288.46ZM354-400H606l-46-46V-760H400v314l-46,46Zm126,0Z'
    ),
    // Antigravity: KeepOffIcon (原生取消置顶 Unpin)
    unpin: mp(
      'M660-820v60H620v307l-60-60V-760H400v87l-64.31-64.31l-20.31-43H300V-820H660ZM480-90l-30-30V-340H268.46v-60L340-471.54v-62.92l-254.77-256l42.15-42.15L817.23-142.77l-43.38,42.15L534.46-340H510v220L480-90ZM354-400H475.23l-74-73.23L400-446l-46,46ZM480-593ZM401.23-473.23Z'
    ),
    // Antigravity: MarkChatUnreadIcon (原生标为未读)
    unread: mp(
      'M100-118.46V-787.69Q100-818 121-839t51.31-21H574q-3.23,15-3.42,29.81T572.46-800H172.31q-4.62,0-8.46,3.85T160-787.69v523.08L216-320H787.69q4.62,0 8.46-3.85t3.85-8.46V-635.15Q817.23-639 832.04-645T860-660.77v328.46Q860-302 839-281t-51.31,21H241.54L100-118.46Zm60-669.23v455.38q0,5.39 0,8.85t0,3.46v27.69V-787.69q0-5.39 0-8.85t0-3.46q0,9.23 0,10.77t0,1.54Zm522.12,44.81Q650-775 650-820.77t32.12-77.88T760-930.77t77.88,32.12T870-820.77t-32.12,77.88T760-710.77t-77.88-32.12Z'
    ),
    // Antigravity: MarkChatReadIcon (原生标为已读)
    read: mp(
      'M694-174.23L567.23-302L609-343.77l85,85l170-170L905.77-386L694-174.23ZM100-118.46V-787.69Q100-818 121-839t51.31-21H787.69Q818-860 839-839t21,51.31V-510H800V-787.69q0-4.62-3.85-8.46T787.69-800H172.31q-4.62,0-8.46,3.85T160-787.69v523.08L216-320H490v60H241.54L100-118.46ZM160-320v27.69V-800v480Z'
    ),
    // Antigravity: DriveFolderUploadIcon (移入空间/主题)
    move: mp(
      'M450-295.39h60v-178L584.38-399l42.15-42.15L480-587.69L334.23-441.92l42.15,42.15L450-473.39v178ZM172.31-180Q142-180 121-201t-21-51.31V-707.69Q100-738 121-759t51.31-21H391.92l80,80H787.69Q818-700 839-679t21,51.31v375.38Q860-222 839-201t-51.31,21H172.31Zm0-60H787.69q5.39,0 8.85-3.46t3.46-8.85V-627.69q0-5.39-3.46-8.85T787.69-640H447.38l-80-80H172.31q-5.39,0-8.85,3.46T160-707.69v455.38q0,5.39 3.46,8.85t8.85,3.46ZM160-240q0,0 0-3.46t0-8.85V-707.69q0-5.39 0-8.85t0-3.46v80q0,0 0,3.46t0,8.85v375.38q0,5.39 0,8.85t0,3.46Z'
    ),
    // Antigravity: RemoveIcon (原生移出分组)
    remove: mp(
      'M250-450q-12.75,0-21.37-8.63T220-480.01t8.62-21.37T250-510H710q12.75,0 21.37,8.63T740-479.99t-8.62,21.37T710-450H250Z'
    ),
    // Antigravity: ContentCopyIcon
    copy: mp(
      'M362.31-260Q332-260 311-281t-21-51.31V-787.69Q290-818 311-839t51.31-21H697.69Q728-860 749-839t21,51.31v455.38Q770-302 749-281t-51.31,21H362.31Zm0-60H697.69q4.62,0 8.46-3.85t3.85-8.46V-787.69q0-4.62-3.85-8.46T697.69-800H362.31q-4.62,0-8.46,3.85T350-787.69v455.38q0,4.62 3.85,8.46t8.46,3.85Zm-140,200Q192-120 171-141t-21-51.31V-677.69q0-12.77 8.62-21.38T180-707.69t21.38,8.62T210-677.69v485.38q0,4.62 3.85,8.46t8.46,3.85H587.69q12.77,0 21.38,8.62T617.69-150t-8.62,21.38T587.69-120H222.31ZM350-320q0,0 0-3.85t0-8.46V-787.69q0-4.62 0-8.46t0-3.85t0,3.85t0,8.46v455.38q0,4.62 0,8.46t0,3.85Z'
    ),
    // Antigravity: SettingsRoundedIcon
    settings: mp(
      'M435.69-100q-20.46,0-35.35-13.58T382.23-147l-9.77-74.85q-16.08-5.38-32.96-15.08t-30.19-20.77L240-228.23q-18.85,8.31-37.88,1.62t-29.58-24.31l-45.08-78.15q-10.54-17.61-6.08-37.27t20.46-32.42l59.92-45q-1.38-8.92-1.96-17.92t-0.58-17.92q0-8.54 0.58-17.35t1.96-19.27l-59.92-45q-16-12.77-20.27-32.61t6.27-37.46l44.69-77q10.54-17.23 29.58-24.11T240-731l68.92,29.08q14.46-11.46 30.89-20.96t32.27-15.27L382.23-813q3.23-19.85 18.11-33.42T435.69-860h88.61q20.46,0 35.35,13.58T577.77-813l9.77,75.23q18,6.54 32.58,15.27t29.42,20.58L720.39-731q18.85-8.31 37.88-1.42t29.58,24.11l44.69,77.38q10.54,17.61 6.08,37.27t-20.46,32.42l-61.46,46.15q2.15,9.69 2.35,18.12T759.23-480q0,8.15-0.38,16.58t-2.77,19.27l60.31,45.39q16,12.77 20.65,32.42t-5.88,37.27l-45.31,77.77Q775.31-233.69 756.08-227T718-228.62l-68.46-29.46q-14.85,11.85-30.31,20.96t-31.69,14.88L577.77-147q-3.23,19.85-18.11,33.42T524.31-100H435.69ZM440-160h78.62L533-267.15q30.62-8 55.96-22.73t48.88-37.88L737.23-286l39.38-68l-86.77-65.38q5-15.54 6.81-30.46T698.46-480q0-15.62-1.81-30.15t-6.81-29.69L777.38-606L738-674L637.46-631.62q-20.08-21.46-48.12-37.92t-56.73-23.31L520-800H440.62L427.38-693.23q-30.62,7.23-56.54,22.15t-49.46,38.46L222-674l-39.38,68L269-541.62q-5,14.23-7,29.62t-2,32.38Q260-464 262-449t6.62,29.62l-86,65.38L222-286l99-42q22.77,23.38 48.69,38.31T427-266.77L440-160Zm40.46-200q49.92,0 84.96-35.04T600.46-480t-35.04-84.96T480.46-600q-50.54,0-85.27,35.04T360.46-480t34.73,84.96T480.46-360ZM480-480Z'
    ),
    // Antigravity: OpenInNewIcon
    external: mp(
      'M212.31-140Q182-140 161-161t-21-51.31V-747.69Q140-778 161-799t51.31-21H464.61v60H212.31q-4.62,0-8.46,3.85T200-747.69v535.38q0,4.62 3.85,8.46t8.46,3.85H747.69q4.62,0 8.46-3.85t3.85-8.46V-464.61h60v252.31Q820-182 799-161t-51.31,21H212.31ZM388.77-346.62l-42.15-42.15L717.85-760H560v-60H820v260H760V-717.85L388.77-346.62Z'
    ),
    // Antigravity: SplitscreenVerticalAddIcon (向右分屏)
    split: mp(
      'M760-760h-0.62q-73.62,0-122.96,0t-49.35,0t0.92,0t2.15,0h-2.46q0,0 3.46,0t8.85,0H747.69q5.39,0 8.85,0t3.46,0ZM527.69-747.69q0-30.31 21-51.31T600-820H747.69Q778-820 799-799t21,51.31v375.38q-8.08,0-16.15,0t-16.15,0q-7.54,0-14.46,0t-13.23,0V-747.69q0-5.39-3.46-8.85T747.69-760H600q-5.39,0-8.85,3.46t-3.46,8.85v604.61q-25.69-3.08-42.85-22.73t-17.15-46.5V-747.69ZM212.31-140Q182-140 161-161t-21-51.31V-747.69Q140-778 161-799t51.31-21H360.38q30.31,0 51.31,21t21,51.31v535.38q0,30.31-21,51.31t-51.31,21H212.31ZM372.69-747.69q0-5.39-3.46-8.85T360.38-760H212.31q-5.39,0-8.85,3.46T200-747.69v535.38q0,5.39 3.46,8.85t8.85,3.46H360.38q5.39,0 8.85-3.46t3.46-8.85V-747.69Zm0-12.31q0,0-3.46,0t-8.85,0H212.31q-5.39,0-8.85,0T200-760t3.46,0t8.85,0H360.38q5.39,0 8.85,0t3.46,0ZM760-55.39V-140H675.38v-60H760v-84.62h60V-200h84.62v60H820v84.62H760Z'
    ),
    // Antigravity: SplitscreenAddIcon (向下分屏)
    splitDown: mp(
      'M200-200q0,0 0-3.46t0-8.85V-360q0-5.39 0-8.85t0-3.46v2.85q0-0.62 0-0.92t0-1.92q0,0 0,49.54T200-200Zm12.31,60Q182-140 161-161t-21-51.31V-360q0-30.31 21-51.31t51.31-21H747.69q26.85,0 46.31,17.35t22.54,42.65H212.31q-5.39,0-8.85,3.46T200-360v147.69q0,5.39 3.46,8.85t8.85,3.46H587.69q0,6.92 0,13.85t0,13.85q0,8.69 0,16.77t0,15.54H212.31Zm0-387.31q-30.31,0-51.31-21t-21-51.31V-747.69Q140-778 161-799t51.31-21H747.69Q778-820 799-799t21,51.31v148.08q0,30.31-21,51.31t-51.31,21H212.31Zm0-60H747.69q5.39,0 8.85-3.46t3.46-8.85V-747.69q0-5.39-3.46-8.85T747.69-760H212.31q-5.39,0-8.85,3.46T200-747.69v148.08q0,5.39 3.46,8.85t8.85,3.46Zm-12.31,0q0,0 0-3.46t0-8.85V-747.69q0-5.39 0-8.85t0-3.46t0,3.46t0,8.85v148.08q0,5.39 0,8.85t0,3.46ZM760-55.39V-140H675.38v-60H760v-84.62h60V-200h84.62v60H820v84.62H760Z'
    ),
    // Antigravity: ForkLeftIcon (Fork 会话分支)
    fork: mp(
      'M530-140V-290.77q-18.77-68.62-66-101.81T360.85-425.77q-16.39,0-33.15,1.88t-32.77,4.65l73.39,74l-42.15,42.15L180-449.23L326.15-595.38l42.15,42.15l-73.39,74q14.77-2.77 30.54-4.15t32.92-1.38q49.39,0 93.96,18.69T530-407.54V-704.69l-74,74l-42.15-42.77L560-819.61L706.15-673.46L664-631.31l-74-73.39V-140H530Z'
    ),
    // Antigravity: ScheduleIcon (浮窗最近更新时间)
    schedule: mp(
      'M584-314l42-42l-116-116v-188h-60v212l134,134ZM480-100q-78.84,0-148.2-29.92t-120.68-81.21t-81.25-120.63T100-480t29.92-148.2t81.21-120.68t120.63-81.25T480-860t148.2,29.92t120.68,81.21t81.25,120.63T860-480t-29.92,148.2t-81.21,120.68t-120.63,81.25T480-100Zm0-60q134,0 227-93t93-227t-93-227t-227-93t-227,93t-93,227t93,227t227,93Z'
    ),
    // Antigravity: StopCircleIcon (原生停止会话)
    stop: mp(
      'M330-330H630V-630H330v300ZM480.07-100q-78.84,0-148.2-29.92T211.18-211.13T129.93-331.76T100-479.93t29.92-148.2t81.21-120.68t120.63-81.25T479.93-860t148.2,29.92t120.68,81.21t81.25,120.63T860-480.07t-29.92,148.2T748.87-211.18T628.24-129.93T480.07-100ZM480-160q134,0 227-93t93-227T707-707T480-800T253-707T160-480t93,227t227,93Zm0-320Z'
    ),
    // Antigravity: CheckIcon
    check: mp(
      'M382-339.38L727.54-684.92q8.92-8.92 20.88-9.12t21.27,9.12T779-663.54t-9.31,21.38l-362.38,363Q396.46-268.31 382-268.31t-25.31-10.85l-167-167q-8.92-8.92-8.81-21.19t9.42-21.58t21.38-9.31t21.38,9.31L382-339.38Z'
    ),
    // Material Symbols 400: vital_signs (活跃会话区标题)
    activity: mp(
      'M334-199q-13-9-18-23l-97-228H48v-60h213l102 241 187-467q5-14 18-23t29-9q16 0 29 9t18 23l97 226h171v60H699L597-689 410-222q-5 14-18 23t-29 9q-16 0-29-9Z'
    ),
    // 活跃会话单项移出图标（24x24）
    activeRemove: {
      viewBox: '0 0 24 24',
      fill: 'currentColor',
      shapes: [
        {
          tag: 'path',
          attrs: {
            d: 'M9.15,16.25L12,13.4l2.85,2.85l1.4-1.4L13.4,12l2.85-2.85l-1.4-1.4L12,10.6L9.15,7.75l-1.4,1.4L10.6,12L7.75,14.85l1.4,1.4ZM5,19V5V19q0,0 0-0.02V19Zm0,2q-0.83,0-1.41-0.59T3,19V5Q3,4.17 3.59,3.59T5,3H19q0.83,0 1.41,0.59T21,5v8.35q-0.47-0.18-0.97-0.26T19,13V5H5V19h8q0,0.52 0.09,1.02T13.35,21H5Zm14,2l-1.4-1.4L19.18,20H15V18h4.18L17.6,16.4L19,15l4,4l-4,4Z',
          },
        },
      ],
    },
    // 活跃会话清空/全部移出图标（24x24）
    activeClearAll: {
      viewBox: '0 0 24 24',
      fill: 'currentColor',
      shapes: [
        {
          tag: 'path',
          attrs: {
            d: 'M3,17V15H17v2H3Zm2-4V11H19v2H5ZM7,9V7H21V9H7Z',
          },
        },
      ],
    },
    // Antigravity: WarningIcon
    alert: mp(
      'M74.62-140L480-840L885.38-140H74.62ZM178-200H782L480-720L178-200Zm324.92-57.08q9.38-9.38 9.38-22.92t-9.38-22.92T480-312.31t-22.92,9.38T447.69-280t9.38,22.92T480-247.69t22.92-9.38ZM450-352.31h60v-200H450v200ZM480-460Z'
    ),
    // Material Symbols 400 Outlined: graph_7 (Google Fonts 官方原版矢量；原路径占满 40~920，扩充 viewBox 四周留白以与其他图标视觉对齐)
    graph: mp(
      'M479.53-40q-46.47 0-79-32.67Q368-105.33 368-152q0-15.44 3.5-29.22T382-207L207-382q-12 7-25.98 10.5Q167.05-368 152-368q-47.06 0-79.53-32.74Q40-433.47 40-480.24 40-527 72.47-559.5 104.94-592 152-592q38 0 67.5 23.5T259-510h113q8-28 28.5-48.5T450-587v-113q-35-10-58.5-39.5T368-808q0-46.67 32.74-79.33Q433.47-920 480.24-920q46.76 0 79.26 32.67Q592-854.67 592-808q0 15.05-4 29.03Q584-765 577-753l176 176q12-7 25.97-11 13.98-4 29.03-4 46.67 0 79.33 32.74Q920-526.53 920-479.76q0 46.76-32.67 79.26Q854.67-368 808-368q-39 0-68.5-23.5T700-450H587q-8 29-28.5 49.5T510-372v112q35 10 58.5 40.08T592-152q0 46.67-33 79.33Q526-40 479.53-40ZM450-260v-111.63Q436-376 423.5-383q-12.5-7-23-17.5t-17.5-23q-7-12.5-11.37-26.5H259q-1 3-2.25 6l-2.5 6q-1.25 3-2.25 6t-3 6l32 32q26 26 56 56.5t56 56.5l32 32q3-2 6-3.5l6-3q3-1.5 6.5-2.5t6.5-2Zm137-250h113q1-3 2-6.5t2.5-6.5q1.5-3 3.5-6t3-6l-32-32-56-56-56-56-32-32q-3 1-6 3t-6 3.5q-3 1.5-6.5 2.5t-6.5 2v113q14 4 26.5 11t22.5 17q10 10 17 22.5t11 26.5Zm221 82q21 0 36.5-14.93t15.5-37Q860-502 844.5-517t-37-15q-21.5 0-36.5 14.93t-15 37Q756-458 770.95-443T808-428Zm-328.07 0Q502-428 517-442.93t15-37Q532-502 517.07-517t-37-15Q458-532 443-517.07t-15 37Q428-458 442.93-443t37 15Zm0 328Q502-100 517-115.5t15-37q0-21.5-14.93-36.5t-37-15Q458-204 443-189.05T428-152q0 21 14.93 36.5t37 15.5ZM152.5-428q21.5 0 36.5-14.93t15-37Q204-502 189.05-517T152-532q-21 0-36.5 14.93t-15.5 37Q100-458 115.5-443t37 15Zm327.43-328Q502-756 517-770.95T532-808q0-21-14.93-36.5t-37-15.5Q458-860 443-844.5t-15 37q0 21.5 14.93 36.5t37 15Z',
      '-70 -1030 1100 1100'
    ),
    // Material Symbols 400: dock_to_right / left_panel_open (抽屉内左侧视图栏开关)
    dockLeft: mp(
      'M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm180-80h380v-560H380v560Zm-60 0v-560H200v560h120Z'
    ),
    // Material Symbols 400: play_arrow (生长动画)
    play: mp('M320-200v-560l440 280-440 280Zm80-280Zm0 134 210-134-210-134v268Z'),
    // Material Symbols 400: download (保存图片)
    download: mp(
      'M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z'
    ),
    // Material Symbols 400: restart_alt (恢复默认设置)
    reset: mp(
      'M440-122q-121-15-200.5-105.5T160-440q0-66 26-126.5T260-672l57 57q-38 34-57.5 79T240-440q0 88 56 155.5T440-202v80Zm80 0v-80q87-16 143.5-83T720-440q0-100-70-170t-170-70h-3l44 44-56 56-140-140 140-140 56 56-44 44h3q134 0 227 93t93 227q0 121-79.5 211.5T520-122Z'
    ),
    // Material Symbols 400: tune (跨晶键过滤 / 边栏设置)
    filter: mp(
      'M440-120v-240h80v80h320v80H520v80h-80Zm-320-80v-80h240v80H120Zm160-160v-80H120v-80h160v-80h80v240h-80Zm160-80v-80h400v80H440Zm160-160v-240h80v80h160v80H680v80h-80Zm-480-80v-80h400v80H120Z'
    ),
    sidebarCustomize: mp(
      'M440-120v-240h80v80h320v80H520v80h-80Zm-320-80v-80h240v80H120Zm160-160v-80H120v-80h160v-80h80v240h-80Zm160-80v-80h400v80H440Zm160-160v-240h80v80h160v80H680v80h-80Zm-480-80v-80h400v80H120Z'
    ),
    // Material Symbols 400: unarchive (取消归档)
    unarchive: mp(
      'M450-290h60v-166l74 74 42-42-146-146-146 146 42 42 74-74v166ZM212.31-140Q182-140 161-161t-21-51.31V-692q0-14 4.88-26.62t13.5-23.23l67.31-81.84q10-12 24.42-18.66 14.43-6.65 29.89-6.65h400q15.46 0 29.89 6.65 14.42 6.66 24.42 18.66l67.31 81.84q8.62 10.61 13.5 23.23Q820-706 820-692v479.69Q820-182 799-161t-51.31 21H212.31ZM208-700h544l-64-78.46q-2.31-2.31-5-3.46-2.69-1.16-6.15-1.16H283.15q-3.46 0-6.15 1.16-2.69 1.15-5 3.46L208-700Zm-8 60v427.69q0 5.39 3.46 8.85t8.85 3.46h535.38q5.39 0 8.85-3.46t3.46-8.85V-640H200Zm280 220Z'
    ),
    // Material Symbols 400: center_focus_strong (适应画布)
    fitView: mp(
      'M480-320q-66 0-113-47t-47-113q0-66 47-113t113-47q66 0 113 47t47 113q0 66-47 113t-113 47Zm0-80q33 0 56.5-23.5T560-480q0-33-23.5-56.5T480-560q-33 0-56.5 23.5T400-480q0 33 23.5 56.5T480-400ZM200-120q-33 0-56.5-23.5T120-200v-160h80v160h160v80H200Zm400 0v-80h160v-160h80v160q0 33-23.5 56.5T760-120H600ZM120-600v-160q0-33 23.5-56.5T200-840h160v80H200v160h-80Zm640 0v-160H600v-80h160q33 0 56.5 23.5T840-760v160h-80Z'
    ),
    // Material Symbols 400: open_in_full (切换宽屏)
    maximize: mp(
      'M120-120v-320h80v184l504-504H520v-80h320v320h-80v-184L256-200h184v80H120Z'
    ),
    // Material Symbols 400: close
    close: mp(
      'm256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z'
    ),
  };

  let nativeIconRegistry = { icons: Object.create(null), strokeWidth: '' };
  let stickGradientSeq = 0;

  function setNativeIconRegistry(registry) {
    if (!registry || typeof registry !== 'object') {
      nativeIconRegistry = { icons: Object.create(null), strokeWidth: '' };
      return;
    }
    nativeIconRegistry = {
      icons: registry.icons && typeof registry.icons === 'object' ? registry.icons : Object.create(null),
      strokeWidth: typeof registry.strokeWidth === 'string' ? registry.strokeWidth : '',
    };
  }

  function markOwned(node) {
    if (node && node.setAttribute) {
      for (const [k, v] of NO_TRANSLATE_ATTRS) node.setAttribute(k, v);
    }
    return node;
  }

  function el(doc, tag, cls, text, attrs, children) {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (tag === 'button') node.type = 'button';
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
    }
    if (Array.isArray(children)) {
      for (const ch of children) {
        if (ch) node.appendChild(ch);
      }
    }
    return node;
  }

  function makeIcon(doc, name, size = 16) {
    const nativeTpl = nativeIconRegistry.icons && nativeIconRegistry.icons[name];
    const svg = doc.createElementNS(SVG_NS, 'svg');
    if (nativeTpl && Array.isArray(nativeTpl.shapes) && nativeTpl.shapes.length > 0) {
      svg.setAttribute('viewBox', nativeTpl.viewBox || '0 -960 960 960');
      svg.setAttribute('width', String(size));
      svg.setAttribute('height', String(size));
      if (nativeTpl.fill) {
        svg.setAttribute('fill', nativeTpl.fill);
      } else {
        svg.setAttribute('fill', 'currentColor');
      }
      if (nativeTpl.stroke && nativeTpl.stroke !== 'none') {
        svg.setAttribute('stroke', nativeTpl.stroke);
        svg.setAttribute('stroke-width', nativeTpl.strokeWidth || nativeIconRegistry.strokeWidth || DEFAULT_STROKE_WIDTH);
        svg.setAttribute('stroke-linecap', nativeTpl.strokeLinecap || 'round');
        svg.setAttribute('stroke-linejoin', nativeTpl.strokeLinejoin || 'round');
      }
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('class', `${nativeTpl.className || ''} shrink-0`.trim());
      svg.setAttribute('data-lt-icon-source', 'native');
      for (const sh of nativeTpl.shapes) {
        const shapeEl = doc.createElementNS(SVG_NS, sh.tag);
        for (const [k, v] of Object.entries(sh.attrs || {})) {
          shapeEl.setAttribute(k, String(v));
        }
        svg.appendChild(shapeEl);
      }
      return svg;
    }

    const def = NATIVE_ICONS[name];
    svg.setAttribute('viewBox', def?.viewBox || '0 -960 960 960');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.style.width = `${size}px`;
    svg.style.height = `${size}px`;
    svg.style.flexShrink = '0';
    if (name === 'stickFilled') {
      const gradId = `lt-stick-grad-${++stickGradientSeq}`;
      const defs = doc.createElementNS(SVG_NS, 'defs');
      const lg = doc.createElementNS(SVG_NS, 'linearGradient');
      lg.setAttribute('id', gradId);
      lg.setAttribute('x1', '0%');
      lg.setAttribute('y1', '0%');
      lg.setAttribute('x2', '100%');
      lg.setAttribute('y2', '100%');
      for (const [offset, cls] of [
        ['0%', 'lt-stick-stop-1'],
        ['52%', 'lt-stick-stop-2'],
        ['100%', 'lt-stick-stop-3'],
      ]) {
        const stopEl = doc.createElementNS(SVG_NS, 'stop');
        stopEl.setAttribute('offset', offset);
        stopEl.setAttribute('class', cls);
        lg.appendChild(stopEl);
      }
      defs.appendChild(lg);
      svg.appendChild(defs);
      svg.setAttribute('fill', `url(#${gradId})`);
    } else {
      svg.setAttribute('fill', def?.fill || 'currentColor');
    }
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'shrink-0');
    svg.setAttribute('data-lt-icon-source', 'native-builtin');
    for (const sh of def?.shapes || []) {
      const shapeEl = doc.createElementNS(SVG_NS, sh.tag);
      for (const [k, v] of Object.entries(sh.attrs || {})) {
        shapeEl.setAttribute(k, String(v));
      }
      svg.appendChild(shapeEl);
    }
    return svg;
  }

  function makeIconBtn(doc, iconName, size, label, onClick, extraCls = '') {
    const btn = el(doc, 'button', `${NATIVE_ICON_BTN_CLASS}${extraCls ? ' ' + extraCls : ''}`, null, {
      'aria-label': label,
      title: label,
    }, [makeIcon(doc, iconName, size)]);
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick(btn, e);
    });
    return btn;
  }

  function formatRelativeTime(tsMs, nowLabel = 'now') {
    if (!tsMs) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
    if (diffSec < 60) return nowLabel;
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h`;
    return `${Math.floor(hrs / 24)}d`;
  }

  function formatHoverDateTime(tsMs, locale = 'en') {
    if (!tsMs) return '';
    const d = new Date(tsMs);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    const sameYear = d.getFullYear() === new Date().getFullYear();
    const isZh = String(locale || '').toLowerCase().startsWith('zh');
    const hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    if (isZh) {
      const yearPrefix = sameYear ? '' : `${d.getFullYear()}年`;
      return `${yearPrefix}${d.getMonth() + 1}月${d.getDate()}日, ${hhmm}`;
    }
    try {
      const datePart = new Intl.DateTimeFormat('en-US', {
        ...(sameYear ? {} : { year: 'numeric' }),
        month: 'short',
        day: 'numeric',
      }).format(d);
      return `${datePart}, ${hhmm}`;
    } catch {
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}, ${hhmm}`;
    }
  }

  function positionPopup(win, node, anchorRect, mode = 'below') {
    if (!node || !anchorRect || !win) return;
    node.style.visibility = 'hidden';
    node.style.left = '0px';
    node.style.top = '0px';
    const r = node.getBoundingClientRect ? node.getBoundingClientRect() : { width: 190, height: 140 };
    const vw = win.innerWidth || 1280;
    const vh = win.innerHeight || 800;
    let left;
    let top;
    if (mode === 'beside') {
      let side = 'right';
      left = anchorRect.right + 4;
      if (left + r.width > vw - 8) {
        const flipped = anchorRect.left - r.width - 4;
        if (flipped >= 8) {
          left = flipped;
          side = 'left';
        } else {
          left = Math.max(8, vw - r.width - 8);
        }
      }
      left = Math.max(8, left);
      top = Math.max(8, Math.min(anchorRect.top - 5, vh - r.height - 8));
      node.setAttribute?.('data-lt-side', side);
    } else if (mode === 'above') {
      left = anchorRect.left + r.width > vw - 8 ? Math.max(8, anchorRect.right - r.width) : Math.max(8, anchorRect.left);
      top = anchorRect.top - r.height - 4;
      if (top < 8) {
        top = Math.min(vh - r.height - 8, anchorRect.bottom + 4);
      }
      top = Math.max(8, top);
    } else {
      left = anchorRect.left + r.width > vw - 8 ? Math.max(8, anchorRect.right - r.width) : Math.max(8, anchorRect.left);
      top = anchorRect.bottom + 4;
      if (top + r.height > vh - 8) {
        top = Math.max(8, anchorRect.top - r.height - 4);
      }
    }
    node.style.left = `${Math.round(left)}px`;
    node.style.top = `${Math.round(top)}px`;
    node.style.visibility = '';
  }

  function resolveAnchorRect(anchor) {
    if (anchor && typeof anchor.getBoundingClientRect === 'function') {
      return anchor.getBoundingClientRect();
    }
    if (anchor && (typeof anchor.clientX === 'number' || typeof anchor.clientY === 'number')) {
      return { left: anchor.clientX, right: anchor.clientX, top: anchor.clientY, bottom: anchor.clientY };
    }
    return { left: 100, right: 120, top: 100, bottom: 120 };
  }

  /**
   * 弹出菜单管理器：支持悬停二级菜单、150ms hover intent 防断触、视口边界自动翻转与完整键盘导航。
   */
  function createMenuManager(win, doc, opts = {}) {
    const onClose = typeof opts?.onClose === 'function' ? opts.onClose : null;
    let rootMenuEl = null;
    let subMenuEl = null;
    let openRowEl = null;
    let hoverIntentTimer = 0;
    let closeSubTimer = 0;
    let activeSubTrigger = null;

    const clearTimers = () => {
      if (hoverIntentTimer) {
        clearTimeout(hoverIntentTimer);
        hoverIntentTimer = 0;
      }
      if (closeSubTimer) {
        clearTimeout(closeSubTimer);
        closeSubTimer = 0;
      }
    };

    function closeSubmenu() {
      clearTimers();
      if (subMenuEl) {
        subMenuEl.remove();
        subMenuEl = null;
      }
      if (activeSubTrigger) {
        activeSubTrigger.removeAttribute('data-highlighted');
        activeSubTrigger.setAttribute('aria-expanded', 'false');
        activeSubTrigger = null;
      }
    }

    function closeAll(silent = false) {
      const wasOpen = Boolean(rootMenuEl || subMenuEl || openRowEl);
      closeSubmenu();
      if (rootMenuEl) {
        rootMenuEl.remove();
        rootMenuEl = null;
      }
      if (openRowEl) {
        openRowEl.removeAttribute('data-menu-open');
        openRowEl = null;
      }
      if (wasOpen && !silent && onClose) {
        onClose();
      }
    }

    function scheduleCloseSub() {
      if (closeSubTimer) clearTimeout(closeSubTimer);
      closeSubTimer = setTimeout(() => {
        closeSubTimer = 0;
        closeSubmenu();
      }, HOVER_INTENT_MS);
    }

    function queryMenuItems(menuEl) {
      if (!menuEl || typeof menuEl.querySelectorAll !== 'function') return [];
      return Array.from(menuEl.querySelectorAll('.lt-popup-item')).filter(
        (node) => node.getAttribute?.('aria-disabled') !== 'true' && node.getAttribute?.('data-disabled') === null
      );
    }

    function setHighlightedItem(menuEl, targetItem) {
      for (const node of queryMenuItems(menuEl)) {
        if (node === targetItem || (!menuEl.className?.includes('lt-popup-sub') && node === activeSubTrigger && subMenuEl)) {
          node.setAttribute('data-highlighted', '');
        } else {
          node.removeAttribute('data-highlighted');
        }
      }
    }

    function bindMenuKeyboard(menuEl, isSubmenu) {
      menuEl.addEventListener('keydown', (e) => {
        const items = queryMenuItems(menuEl);
        const cur = items.indexOf(doc.activeElement);
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          if (items.length) {
            const next = items[(cur + 1 + items.length) % items.length];
            setHighlightedItem(menuEl, next);
            next.focus?.();
          }
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          if (items.length) {
            const prev = items[(cur - 1 + items.length) % items.length];
            setHighlightedItem(menuEl, prev);
            prev.focus?.();
          }
        } else if (e.key === 'Home') {
          e.preventDefault();
          e.stopPropagation();
          if (items.length) {
            setHighlightedItem(menuEl, items[0]);
            items[0].focus?.();
          }
        } else if (e.key === 'End') {
          e.preventDefault();
          e.stopPropagation();
          if (items.length) {
            setHighlightedItem(menuEl, items[items.length - 1]);
            items[items.length - 1].focus?.();
          }
        } else if (e.key === 'ArrowLeft' && isSubmenu) {
          e.preventDefault();
          e.stopPropagation();
          const prev = activeSubTrigger;
          closeSubmenu();
          prev?.setAttribute?.('data-highlighted', '');
          prev?.focus?.();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (isSubmenu) {
            const prev = activeSubTrigger;
            closeSubmenu();
            prev?.setAttribute?.('data-highlighted', '');
            prev?.focus?.();
          } else {
            closeAll();
          }
        }
      });
    }

    function buildMenuDom(items, isSubmenu) {
      const box = markOwned(
        el(doc, 'div', `${NATIVE_MENU_CLASS}${isSubmenu ? ' lt-popup-sub' : ''}`, null, {
          role: 'menu',
          tabindex: '-1',
        })
      );
      box.addEventListener('pointerdown', (e) => e.stopPropagation());
      if (isSubmenu) {
        box.addEventListener('pointerenter', () => {
          if (closeSubTimer) {
            clearTimeout(closeSubTimer);
            closeSubTimer = 0;
          }
        });
        box.addEventListener('pointerleave', () => scheduleCloseSub());
      }

      const switchRefs = [];
      const syncSwitches = () => {
        for (const ref of switchRefs) {
          const nextChecked = Boolean(ref.item.getChecked ? ref.item.getChecked() : ref.item.checked);
          ref.btn.setAttribute('aria-checked', nextChecked ? 'true' : 'false');
          ref.switchEl.setAttribute('data-checked', nextChecked ? '1' : '0');
        }
      };

      for (const item of items) {
        if (!item) continue;
        if (item.sep) {
          box.appendChild(el(doc, 'div', NATIVE_MENU_SEP_CLASS, null, { role: 'separator' }));
          continue;
        }
        if (item.empty) {
          box.appendChild(el(doc, 'div', 'lt-popup-empty', item.empty));
          continue;
        }
        const hasSub = Array.isArray(item.submenu);
        const isSwitch = item.type === 'switch';
        const isDisabled = Boolean(item.disabled);
        const initialChecked = isSwitch ? Boolean(item.getChecked ? item.getChecked() : item.checked) : false;
        const switchEl = isSwitch
          ? el(
              doc,
              'span',
              'lt-popup-switch',
              null,
              { 'aria-hidden': 'true', 'data-checked': initialChecked ? '1' : '0' },
              [el(doc, 'span', 'lt-popup-switch-thumb')]
            )
          : null;
        const btn = el(
          doc,
          'div',
          `${NATIVE_MENU_ITEM_CLASS}${item.danger ? ' is-danger' : ''}${isSwitch ? ' is-switch' : ''}`,
          null,
          {
            role: isSwitch ? 'menuitemcheckbox' : 'menuitem',
            tabindex: isDisabled ? null : '-1',
            'aria-disabled': isDisabled ? 'true' : null,
            'data-disabled': isDisabled ? '' : null,
            'aria-checked': isSwitch ? (initialChecked ? 'true' : 'false') : null,
            'aria-haspopup': hasSub ? 'menu' : null,
            'aria-expanded': hasSub ? 'false' : null,
          },
          [
            item.icon ? el(doc, 'span', 'lt-popup-icon', null, { 'data-icon': '1' }, [makeIcon(doc, item.icon, 16)]) : null,
            el(doc, 'span', 'lt-popup-label', item.label),
            item.shortcut ? el(doc, 'span', 'lt-popup-shortcut', item.shortcut) : null,
            !isSwitch && item.checked ? el(doc, 'span', 'lt-popup-hint', null, null, [makeIcon(doc, 'check', 14)]) : null,
            switchEl,
            hasSub ? el(doc, 'span', 'lt-popup-hint', null, null, [makeIcon(doc, 'chevronRight', 14)]) : null,
          ]
        );
        if (isSwitch) {
          switchRefs.push({ item, btn, switchEl });
        }

        if (!isDisabled) {
          btn.addEventListener('focus', () => setHighlightedItem(box, btn));
          btn.addEventListener('blur', () => {
            if (btn !== activeSubTrigger || !subMenuEl) {
              btn.removeAttribute('data-highlighted');
            }
          });
          const clearPressed = () => {
            btn.removeAttribute('data-pressed');
            if (hasSub && activeSubTrigger === btn && subMenuEl) {
              subMenuEl.removeAttribute('data-parent-pressed');
            }
          };
          btn.addEventListener('pointerdown', () => {
            btn.setAttribute('data-pressed', '1');
            if (hasSub && activeSubTrigger === btn && subMenuEl) {
              subMenuEl.setAttribute('data-parent-pressed', '1');
            }
          });
          btn.addEventListener('pointerup', clearPressed);
          btn.addEventListener('pointercancel', clearPressed);
          btn.addEventListener('pointerleave', clearPressed);
        }

        if (hasSub) {
          const openSubNow = (focusFirst = false) => {
            if (isDisabled) return;
            if (closeSubTimer) {
              clearTimeout(closeSubTimer);
              closeSubTimer = 0;
            }
            if (activeSubTrigger === btn && subMenuEl) {
              if (focusFirst) {
                const first = queryMenuItems(subMenuEl)[0];
                if (first) {
                  setHighlightedItem(subMenuEl, first);
                  first.focus?.();
                }
              }
              return;
            }
            closeSubmenu();
            activeSubTrigger = btn;
            setHighlightedItem(box, btn);
            btn.setAttribute('aria-expanded', 'true');
            const sub = buildMenuDom(item.submenu, true);
            doc.body.appendChild(sub);
            subMenuEl = sub;
            positionPopup(win, sub, resolveAnchorRect(btn), 'beside');
            if (focusFirst) {
              const first = queryMenuItems(sub)[0];
              if (first) {
                setHighlightedItem(sub, first);
                first.focus?.();
              }
            }
          };

          btn.addEventListener('pointerenter', () => {
            if (isDisabled) return;
            setHighlightedItem(box, btn);
            if (closeSubTimer) {
              clearTimeout(closeSubTimer);
              closeSubTimer = 0;
            }
            if (hoverIntentTimer) clearTimeout(hoverIntentTimer);
            hoverIntentTimer = setTimeout(() => {
              hoverIntentTimer = 0;
              openSubNow(false);
            }, HOVER_INTENT_MS);
          });
          btn.addEventListener('pointerleave', () => {
            if (hoverIntentTimer) {
              clearTimeout(hoverIntentTimer);
              hoverIntentTimer = 0;
            }
            if (btn !== activeSubTrigger || !subMenuEl) {
              btn.removeAttribute('data-highlighted');
            }
            scheduleCloseSub();
          });
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            openSubNow(false);
          });
          btn.addEventListener('keydown', (e) => {
            if (isDisabled) return;
            if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              openSubNow(true);
            }
          });
        } else {
          const activate = (e) => {
            if (isDisabled) return;
            e.preventDefault();
            e.stopPropagation();
            if (isSwitch) {
              const curChecked = Boolean(item.getChecked ? item.getChecked() : btn.getAttribute('aria-checked') === 'true');
              item.onToggle?.(!curChecked, syncSwitches);
              syncSwitches();
              return;
            }
            closeAll(true);
            try {
              item.onClick?.();
            } finally {
              onClose?.();
            }
          };
          btn.addEventListener('pointerenter', () => {
            if (isDisabled) return;
            setHighlightedItem(box, btn);
            if (hoverIntentTimer) {
              clearTimeout(hoverIntentTimer);
              hoverIntentTimer = 0;
            }
            if (!isSubmenu && subMenuEl) {
              scheduleCloseSub();
            }
          });
          btn.addEventListener('pointerleave', () => {
            btn.removeAttribute('data-highlighted');
          });
          btn.addEventListener('click', activate);
          btn.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              activate(e);
            }
          });
        }

        box.appendChild(btn);
      }

      bindMenuKeyboard(box, isSubmenu);
      return box;
    }

    function open(anchor, items, rowEl = null, openOpts = null) {
      closeAll();
      if (!doc?.body || !Array.isArray(items) || items.length === 0) return null;
      const menu = buildMenuDom(items, false);
      doc.body.appendChild(menu);
      rootMenuEl = menu;
      if (rowEl) {
        openRowEl = rowEl;
        rowEl.setAttribute('data-menu-open', '1');
      }
      const mode = openOpts?.mode === 'above' || openOpts?.mode === 'beside' ? openOpts.mode : 'below';
      positionPopup(win, menu, resolveAnchorRect(anchor), mode);
      return menu;
    }

    function containsNode(target) {
      return Boolean((rootMenuEl && rootMenuEl.contains(target)) || (subMenuEl && subMenuEl.contains(target)));
    }

    return { open, closeAll, closeSubmenu, containsNode, isOpen: () => Boolean(rootMenuEl) };
  }

  /**
   * L4 会话右侧悬浮详情浮窗控制器（复用宿主 .agy-overlay.surface-glass + data-hover-card-popup 体系）。
   */
  function createHoverCardController(win, doc) {
    let cardEl = null;
    let showTimer = 0;
    let hideTimer = 0;
    let currentAnchor = null;

    function clearTimers() {
      if (showTimer) {
        clearTimeout(showTimer);
        showTimer = 0;
      }
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = 0;
      }
    }

    function hide() {
      clearTimers();
      currentAnchor = null;
      if (cardEl) {
        cardEl.remove();
        cardEl = null;
      }
    }

    function scheduleHide(delayMs = 80) {
      if (showTimer) {
        clearTimeout(showTimer);
        showTimer = 0;
      }
      if (!cardEl) {
        currentAnchor = null;
        return;
      }
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        hideTimer = 0;
        hide();
      }, delayMs);
    }

    function showNow(anchorEl, payload) {
      if (!doc?.body || !anchorEl || !payload) return;
      if (cardEl) {
        cardEl.remove();
        cardEl = null;
      }
      const children = [el(doc, 'div', 'lt-hover-card-title', payload.title || '')];
      const metaRows = [];
      if (payload.projectName) {
        metaRows.push(
          el(doc, 'div', 'lt-hover-card-row', null, { 'data-lt-hover-field': 'project' }, [
            el(doc, 'span', 'lt-hover-card-icon', null, null, [makeIcon(doc, 'folder', 13)]),
            el(doc, 'span', 'lt-hover-card-text', payload.projectName),
          ])
        );
      }
      if (payload.topicName) {
        metaRows.push(
          el(doc, 'div', 'lt-hover-card-row', null, { 'data-lt-hover-field': 'topic' }, [
            el(doc, 'span', 'lt-hover-card-icon', null, null, [makeIcon(doc, 'topic', 13)]),
            el(doc, 'span', 'lt-hover-card-text', payload.topicName),
          ])
        );
      }
      if (metaRows.length > 0) {
        children.push(el(doc, 'div', 'lt-hover-card-meta', null, null, metaRows));
      }
      if (payload.updatedText) {
        children.push(
          el(doc, 'div', 'lt-hover-card-time', null, { 'data-lt-hover-field': 'updatedAt' }, [
            el(doc, 'span', 'lt-hover-card-icon', null, null, [makeIcon(doc, 'schedule', 12)]),
            el(doc, 'span', 'lt-hover-card-text', payload.updatedText),
          ])
        );
      }

      cardEl = markOwned(
        el(
          doc,
          'div',
          NATIVE_HOVER_CARD_CLASS,
          null,
          {
            role: 'tooltip',
            'data-hover-card-popup': '',
          },
          children
        )
      );
      doc.body.appendChild(cardEl);
      currentAnchor = anchorEl;
      const rect = resolveAnchorRect(anchorEl);
      const sidebarEl =
        anchorEl.closest?.('[data-testid="conversation-list-sidebar"]') ||
        anchorEl.closest?.('aside') ||
        null;
      const sidebarRect = sidebarEl && typeof sidebarEl.getBoundingClientRect === 'function'
        ? sidebarEl.getBoundingClientRect()
        : null;
      const validSidebarRight =
        sidebarRect && sidebarRect.right >= rect.right && sidebarRect.right - rect.right <= 80
          ? sidebarRect.right
          : rect.right;
      positionPopup(win, cardEl, { left: rect.left, right: validSidebarRight, top: rect.top + 5, bottom: rect.bottom }, 'beside');
    }

    function scheduleShow(anchorEl, getPayload, delayMs = null) {
      clearTimers();
      if (!anchorEl) return;
      const wait = typeof delayMs === 'number' ? delayMs : cardEl ? 60 : 320;
      if (wait <= 0) {
        const payload = typeof getPayload === 'function' ? getPayload() : getPayload;
        if (payload) showNow(anchorEl, payload);
        return;
      }
      showTimer = setTimeout(() => {
        showTimer = 0;
        const payload = typeof getPayload === 'function' ? getPayload() : getPayload;
        if (payload) showNow(anchorEl, payload);
      }, wait);
    }

    return {
      scheduleShow,
      showNow,
      hide,
      scheduleHide,
      isOpen: () => Boolean(cardEl),
      getCurrentAnchor: () => currentAnchor,
    };
  }

  /**
   * 原生 <dialog> 模态弹窗工厂（遵循 Modern Web Guidance：showModal() + 无冗余 ARIA + closedby 回退）。
   */
  function attachDialogBackdropFallback(dialog) {
    if (!dialog || (typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype)) return;
    let pressedOutside = false;
    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e)) dialog.close('');
    });
  }

  function showNativeModal(doc, dialogEl, onFinish) {
    doc.body.appendChild(dialogEl);
    attachDialogBackdropFallback(dialogEl);
    dialogEl.addEventListener(
      'close',
      () => {
        const rv = dialogEl.returnValue || '';
        dialogEl.returnValue = '';
        dialogEl.remove();
        onFinish?.(rv);
      },
      { once: true }
    );
    if (typeof dialogEl.showModal === 'function') {
      dialogEl.showModal();
    } else {
      dialogEl.setAttribute('open', '');
    }
    return dialogEl;
  }

  function openNameModal(doc, { title, initialValue = '', placeholder = '', confirmLabel, cancelLabel, emptyError, onSubmit }) {
    const titleId = `lt-dlg-${Math.random().toString(36).slice(2, 8)}`;
    const input = el(doc, 'input', 'lt-dialog-input no-focus-ring', null, {
      type: 'text',
      placeholder,
      maxlength: '80',
      autofocus: '',
    });
    input.value = initialValue;
    const errEl = el(doc, 'div', 'lt-dialog-err');
    const cancelBtn = el(doc, 'button', 'lt-btn', cancelLabel);
    const okBtn = el(doc, 'button', 'lt-btn lt-btn-primary', confirmLabel);

    const dialog = markOwned(
      el(doc, 'dialog', NATIVE_DIALOG_CLASS, null, { closedby: 'any', 'aria-labelledby': titleId }, [
        el(doc, 'h1', 'lt-dialog-title', title, { id: titleId }),
        input,
        errEl,
        el(doc, 'div', 'lt-dialog-actions', null, null, [cancelBtn, okBtn]),
      ])
    );

    const tryCommit = () => {
      const val = String(input.value || '').trim();
      if (!val) {
        errEl.textContent = emptyError || 'Required';
        input.focus();
        return;
      }
      dialog.close('confirm');
      onSubmit?.(val);
    };

    cancelBtn.addEventListener('click', () => dialog.close('cancel'));
    okBtn.addEventListener('click', tryCommit);
    input.addEventListener('input', () => {
      errEl.textContent = '';
    });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        tryCommit();
      }
    });

    showNativeModal(doc, dialog);
    setTimeout(() => {
      input.focus?.();
      input.select?.();
    }, 10);
    return dialog;
  }

  function openConfirmModal(
    doc,
    {
      title,
      message,
      confirmLabel,
      cancelLabel,
      danger = true,
      requireMatchText = '',
      matchLabel = '',
      matchError = '',
      onConfirm,
    }
  ) {
    const titleId = `lt-dlg-${Math.random().toString(36).slice(2, 8)}`;
    const cancelBtn = el(doc, 'button', 'lt-btn', cancelLabel, { autofocus: '' });
    const okBtn = el(doc, 'button', `lt-btn ${danger ? 'lt-btn-danger' : 'lt-btn-primary'}`, confirmLabel);
    const kids = [
      el(doc, 'h1', 'lt-dialog-title', title, { id: titleId }),
      el(doc, 'p', 'lt-dialog-msg', message),
    ];

    let matchInput = null;
    let errEl = null;
    if (requireMatchText) {
      okBtn.disabled = true;
      matchInput = el(doc, 'input', 'lt-dialog-input no-focus-ring', null, {
        type: 'text',
        placeholder: requireMatchText,
        autocomplete: 'off',
      });
      errEl = el(doc, 'div', 'lt-dialog-err');
      kids.push(el(doc, 'label', 'lt-dialog-label', matchLabel), matchInput, errEl);

      const checkMatch = () => {
        const matched = String(matchInput.value || '').trim() === String(requireMatchText).trim();
        okBtn.disabled = !matched;
        errEl.textContent = !matched && matchInput.value.length > 0 ? matchError : '';
        return matched;
      };
      matchInput.addEventListener('input', checkMatch);
      matchInput.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && checkMatch()) {
          e.preventDefault();
          dialog.close('confirm');
          onConfirm?.();
        }
      });
    }

    kids.push(el(doc, 'div', 'lt-dialog-actions', null, null, [cancelBtn, okBtn]));
    const dialog = markOwned(el(doc, 'dialog', NATIVE_DIALOG_CLASS, null, { closedby: 'any', 'aria-labelledby': titleId }, kids));

    cancelBtn.addEventListener('click', () => dialog.close('cancel'));
    okBtn.addEventListener('click', () => {
      if (requireMatchText && String(matchInput.value || '').trim() !== String(requireMatchText).trim()) {
        errEl.textContent = matchError;
        return;
      }
      dialog.close('confirm');
      onConfirm?.();
    });

    showNativeModal(doc, dialog);
    if (matchInput) {
      setTimeout(() => matchInput.focus?.(), 10);
    }
    return dialog;
  }

  function openRunningBlockedModal(doc, { title, message, runningTitles = [], stopLabel, closeLabel, onStopAll }) {
    const titleId = `lt-dlg-${Math.random().toString(36).slice(2, 8)}`;
    const closeBtn = el(doc, 'button', 'lt-btn', closeLabel, { autofocus: '' });
    const stopBtn = el(doc, 'button', 'lt-btn lt-btn-danger', stopLabel);
    const listEl = el(
      doc,
      'ul',
      'lt-dialog-list',
      null,
      null,
      runningTitles.map((t) => el(doc, 'li', null, t))
    );
    const dialog = markOwned(
      el(doc, 'dialog', NATIVE_DIALOG_CLASS, null, { closedby: 'any', 'aria-labelledby': titleId }, [
        el(doc, 'h1', 'lt-dialog-title', title, { id: titleId }),
        el(doc, 'p', 'lt-dialog-msg', message),
        runningTitles.length ? listEl : null,
        el(doc, 'div', 'lt-dialog-actions', null, null, [closeBtn, onStopAll ? stopBtn : null]),
      ])
    );

    closeBtn.addEventListener('click', () => dialog.close('cancel'));
    stopBtn.addEventListener('click', () => {
      dialog.close('stop');
      onStopAll?.();
    });
    showNativeModal(doc, dialog);
    return dialog;
  }

  function createToastController(doc) {
    let toastEl = null;
    let timer = 0;
    function dismiss() {
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
      if (toastEl) {
        toastEl.remove();
        toastEl = null;
      }
    }
    function show(message, opts = null) {
      if (!doc?.body || !message) return;
      dismiss();
      const children = [el(doc, 'span', null, message)];
      if (opts && opts.actionLabel && typeof opts.onAction === 'function') {
        const btn = el(doc, 'button', 'lt-toast-act', opts.actionLabel);
        btn.addEventListener('click', () => {
          dismiss();
          opts.onAction();
        });
        children.push(btn);
      }
      toastEl = markOwned(el(doc, 'div', NATIVE_TOAST_CLASS, null, { role: 'status', 'aria-live': 'polite' }, children));
      doc.body.appendChild(toastEl);
      timer = setTimeout(dismiss, opts?.durationMs || (opts?.actionLabel ? 4600 : 2400));
    }
    return { show, dismiss };
  }

  function hashString32(raw) {
    const s = String(raw || '');
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function setCssVar(targetEl, name, value) {
    if (!targetEl || !targetEl.style) return;
    if (typeof targetEl.style.setProperty === 'function') {
      targetEl.style.setProperty(name, value);
    } else {
      targetEl.style[name] = value;
    }
  }

  function updateShineRing(ringEl, { seedKey = '', heat = 0, tone = 'running' } = {}) {
    if (!ringEl) return ringEl;
    const toneStr = tone === 'alert' ? 'alert' : 'running';
    if (ringEl.__ltShineTone !== toneStr) {
      ringEl.__ltShineTone = toneStr;
      ringEl.setAttribute?.('data-tone', toneStr);
    }
    const clamped = Math.max(0, Math.min(1, Number.isFinite(Number(heat)) ? Number(heat) : 0));
    const heatStr = clamped.toFixed(2);
    if (ringEl.__ltShineHeat !== heatStr) {
      ringEl.__ltShineHeat = heatStr;
      setCssVar(ringEl, '--lt-shine-heat', heatStr);
    }
    if (seedKey && ringEl.__ltShineSeed !== seedKey) {
      ringEl.__ltShineSeed = seedKey;
      const h1 = hashString32(seedKey);
      const h2 = hashString32(`${seedKey}:dur`);
      const durationSec = 7.6 + ((h2 % 161) / 100); // 7.60s ~ 9.20s，稳定且各会话略有差异
      const delaySec = -(((h1 % 1000) / 1000) * durationSec);
      setCssVar(ringEl, '--lt-shine-duration', `${durationSec.toFixed(2)}s`);
      setCssVar(ringEl, '--lt-shine-delay', `${delaySec.toFixed(2)}s`);
    }
    return ringEl;
  }

  function buildShineRing(doc, opts = {}) {
    const ring = el(doc, 'span', 'lt-shine-ring', null, { 'aria-hidden': 'true' }, [
      el(doc, 'span', 'lt-shine-ring-rotor'),
    ]);
    return updateShineRing(ring, opts);
  }

  function buildGlowDot(doc, tone = 'unread') {
    return el(doc, 'span', 'lt-glow-dot', null, { 'data-tone': tone, 'aria-hidden': 'true' });
  }

  function buildStopFlowIcon(doc, size = 16) {
    const px = `${Math.max(12, Number(size) || 16)}px`;
    const node = el(doc, 'span', 'lt-stop-flow-icon shrink-0', null, {
      'aria-hidden': 'true',
      'data-lt-icon': 'stop-flow',
    });
    if (node.style) {
      node.style.width = px;
      node.style.height = px;
    }
    return node;
  }

  G.__AGY_LATTICE_MODS__ = G.__AGY_LATTICE_MODS__ || {};
  G.__AGY_LATTICE_MODS__.ui = {
    NATIVE_MENU_CLASS,
    NATIVE_MENU_ITEM_CLASS,
    NATIVE_MENU_SEP_CLASS,
    NATIVE_ICON_BTN_CLASS,
    NATIVE_DIALOG_CLASS,
    NATIVE_TOAST_CLASS,
    NATIVE_HOVER_CARD_CLASS,
    markOwned,
    el,
    setNativeIconRegistry,
    makeIcon,
    makeIconBtn,
    formatRelativeTime,
    formatHoverDateTime,
    positionPopup,
    createMenuManager,
    createHoverCardController,
    openNameModal,
    openConfirmModal,
    openRunningBlockedModal,
    createToastController,
    buildShineRing,
    updateShineRing,
    buildGlowDot,
    buildStopFlowIcon,
  };
  if (typeof module === 'object' && module.exports) {
    module.exports = G.__AGY_LATTICE_MODS__.ui;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
